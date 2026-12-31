package run.runnable.numfeelservice.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;
import reactor.util.retry.Retry;
import run.runnable.numfeelservice.controller.dto.LeaderboardResponses.LeaderboardEntry;
import run.runnable.numfeelservice.controller.dto.LeaderboardResponses.LeaderboardResponse;
import tools.jackson.databind.JsonNode;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.LongSupplier;

/**
 * Demo 热门排行榜服务（stale-while-revalidate）。
 * <p>
 * 登录 Umami 统计后台，拉取近 24 小时 / 近 7 天 / 近 30 天 / 历史总榜四个口径的
 * 页面浏览量（{@code type=path}），清洗（剔除首页、广告变体、合并重复子路径、
 * 仅保留 {@code /pages/} 下的真实 demo）后返回结果。
 * <p>
 * 内存保留最近一次成功快照（{@link AtomicReference}）。有快照时请求立即返回快照，
 * 快照过期只触发一次异步刷新（{@link AtomicBoolean} 防并发重复刷新），刷新失败保留旧快照。
 * 冷启动无快照时才同步尝试拉取：单次整体超时约 12 秒、最多重试 1 次并带退避，
 * 仍失败返回 updatedAt=0 的空榜单结构。
 */
@Service
public class LeaderboardService {

    private static final Logger log = LoggerFactory.getLogger(LeaderboardService.class);

    /** 每个榜单返回的最大条目数。 */
    private static final int TOP_LIMIT = 20;
    /** 拉取时向 Umami 请求的原始条目数（多取以便清洗后仍够 TOP_LIMIT）。 */
    private static final int FETCH_LIMIT = 60;
    private static final long DAY_MS = 86_400_000L;
    /** 历史总榜起始时间：站点早于此时间无数据，取 2024-12-01 足够覆盖。 */
    private static final long ALL_TIME_START_MS = 1_733_011_200_000L;

    /** 单次尝试整体超时（登录 + 四个时间窗并发拉取）。 */
    static final Duration DEFAULT_ATTEMPT_TIMEOUT = Duration.ofSeconds(12);
    /** 冷启动失败后最多再重试 1 次，重试前退避 500ms。 */
    static final Duration DEFAULT_RETRY_BACKOFF = Duration.ofMillis(500);
    /** 快照新鲜度目标：15 分钟；定时任务每 10 分钟强制刷新一次。 */
    static final Duration DEFAULT_FRESHNESS_TTL = Duration.ofMinutes(15);
    /** 冷启动最多重试 1 次（总尝试次数 2）。 */
    private static final int MAX_RETRIES = 1;

    private final WebClient umamiWebClient;
    private final String websiteId;
    private final String username;
    private final String password;
    private final Duration attemptTimeout;
    private final Duration retryBackoff;
    private final Duration freshnessTtl;
    private final LongSupplier clock;

    private final AtomicReference<Snapshot> snapshot = new AtomicReference<>();
    private final AtomicBoolean asyncRefreshInFlight = new AtomicBoolean(false);
    private final Object coldStartLock = new Object();
    private Mono<LeaderboardResponse> coldStartFlight;

    /** 最近一次成功快照及其成功写入的本地时间戳。 */
    private record Snapshot(LeaderboardResponse response, long fetchedAtMs) {
    }

    @Autowired
    public LeaderboardService(@Qualifier("umamiWebClient") WebClient umamiWebClient,
                              @Value("${umami.website-id:}") String websiteId,
                              @Value("${umami.username:}") String username,
                              @Value("${umami.password:}") String password) {
        this(umamiWebClient, websiteId, username, password,
                DEFAULT_ATTEMPT_TIMEOUT, DEFAULT_RETRY_BACKOFF, DEFAULT_FRESHNESS_TTL,
                System::currentTimeMillis);
    }

    /** 测试用构造器：可注入更短的超时 / 退避 / 新鲜度与时钟。 */
    LeaderboardService(WebClient umamiWebClient,
                       String websiteId,
                       String username,
                       String password,
                       Duration attemptTimeout,
                       Duration retryBackoff,
                       Duration freshnessTtl,
                       LongSupplier clock) {
        this.umamiWebClient = umamiWebClient;
        this.websiteId = websiteId;
        this.username = username;
        this.password = password;
        this.attemptTimeout = attemptTimeout;
        this.retryBackoff = retryBackoff;
        this.freshnessTtl = freshnessTtl;
        this.clock = clock;
        if (!isConfigured()) {
            log.warn("Umami leaderboard config incomplete (umami.website-id/username/password); "
                    + "leaderboard will stay empty until configured");
        }
    }

    /**
     * 获取排行榜数据（stale-while-revalidate）。
     * <p>
     * 有快照立即返回，绝不等待 Umami；快照过期时触发一次异步刷新。
     * 冷启动无快照时才同步尝试，失败返回空榜单结构。
     *
     * @return 四个口径的榜单及数据更新时间
     */
    public Mono<LeaderboardResponse> getLeaderboard() {
        Snapshot current = snapshot.get();
        if (current != null) {
            if (isStale(current)) {
                triggerAsyncRefresh();
            }
            return Mono.just(current.response());
        }
        return coldStartFetch();
    }

    /**
     * 强制刷新快照（供定时任务预热 / 更新使用）。
     * <p>
     * 绕过当前快照直接拉取 Umami；成功替换快照，失败保留旧快照并记录日志。
     *
     * @return 刷新后的快照；失败时返回旧快照或空榜单结构
     */
    public Mono<LeaderboardResponse> refreshLeaderboard() {
        return fetchWithRetry()
                .doOnNext(response -> {
                    storeSnapshot(response);
                    if (response.updatedAt() > 0) {
                        logFetched("Leaderboard refreshed", response);
                    }
                })
                .onErrorResume(err -> {
                    log.warn("Leaderboard refresh failed, keeping previous snapshot: {}", err.getMessage());
                    Snapshot current = snapshot.get();
                    return Mono.just(current != null ? current.response() : emptyLeaderboard());
                });
    }

    /** 有快照且已超过目标新鲜度时触发一次异步刷新（并发请求只触发一次）。 */
    private void triggerAsyncRefresh() {
        if (!asyncRefreshInFlight.compareAndSet(false, true)) {
            return;
        }
        fetchWithRetry()
                .doOnNext(response -> {
                    storeSnapshot(response);
                    if (response.updatedAt() > 0) {
                        logFetched("Leaderboard async refresh", response);
                    }
                })
                .doOnError(err -> log.warn("Leaderboard async refresh failed, keeping previous snapshot: {}",
                        err.getMessage()))
                .onErrorResume(err -> Mono.empty())
                .doFinally(signal -> asyncRefreshInFlight.set(false))
                .subscribe(response -> { }, err -> log.warn("Leaderboard async refresh error: {}",
                        err.getMessage()));
    }

    /** 冷启动无快照：有界拉取并合并并发请求；失败返回空榜单结构（不写快照）。 */
    private Mono<LeaderboardResponse> coldStartFetch() {
        return Mono.defer(() -> {
            Snapshot existing = snapshot.get();
            if (existing != null) {
                return Mono.just(existing.response());
            }
            Mono<LeaderboardResponse> flight;
            synchronized (coldStartLock) {
                if (coldStartFlight == null) {
                    coldStartFlight = fetchWithRetry()
                            .doOnNext(response -> {
                                storeSnapshot(response);
                                if (response.updatedAt() > 0) {
                                    logFetched("Leaderboard cold start fetched", response);
                                }
                            })
                            .onErrorResume(err -> {
                                log.warn("Leaderboard cold start fetch failed, returning empty leaderboard: {}",
                                        err.getMessage());
                                return Mono.just(emptyLeaderboard());
                            })
                            .doFinally(signal -> {
                                synchronized (coldStartLock) {
                                    coldStartFlight = null;
                                }
                            })
                            .cache();
                }
                flight = coldStartFlight;
            }
            return flight;
        });
    }

    /** 单次尝试整体有界（登录 + 四个时间窗），失败最多重试 1 次并带退避。 */
    private Mono<LeaderboardResponse> fetchWithRetry() {
        if (!isConfigured()) {
            return Mono.just(emptyLeaderboard());
        }
        return login()
                .flatMap(this::fetchAllRanges)
                .timeout(attemptTimeout)
                .retryWhen(Retry.fixedDelay(MAX_RETRIES, retryBackoff));
    }

    private boolean isConfigured() {
        return websiteId != null && !websiteId.isBlank()
                && username != null && !username.isBlank()
                && password != null && !password.isBlank();
    }

    private boolean isStale(Snapshot current) {
        long age = clock.getAsLong() - current.fetchedAtMs();
        return age >= freshnessTtl.toMillis();
    }

    private void storeSnapshot(LeaderboardResponse response) {
        if (response == null || response.updatedAt() <= 0) {
            return;
        }
        snapshot.set(new Snapshot(response, clock.getAsLong()));
    }

    private static void logFetched(String prefix, LeaderboardResponse resp) {
        log.info("{}: 24h={}, 7d={}, 30d={}, all={}", prefix,
                resp.last24Hours().size(), resp.last7Days().size(),
                resp.last30Days().size(), resp.allTime().size());
    }

    private static LeaderboardResponse emptyLeaderboard() {
        return new LeaderboardResponse(List.of(), List.of(), List.of(), List.of(), 0L);
    }

    /** 登录 Umami 换取临时 token。 */
    private Mono<String> login() {
        return umamiWebClient.post()
                .uri("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of("username", username, "password", password))
                .retrieve()
                .bodyToMono(JsonNode.class)
                .handle((body, sink) -> {
                    if (body != null && body.has("token") && !body.get("token").isNull()) {
                        sink.next(body.get("token").asString());
                    } else {
                        sink.error(new IllegalStateException("Umami login returned no token"));
                    }
                });
    }

    /** 并发拉取四个口径并组装快照。 */
    private Mono<LeaderboardResponse> fetchAllRanges(String token) {
        long now = System.currentTimeMillis();
        return Mono.zip(
                        fetchRange(token, now - DAY_MS, now),
                        fetchRange(token, now - 7 * DAY_MS, now),
                        fetchRange(token, now - 30 * DAY_MS, now),
                        fetchRange(token, ALL_TIME_START_MS, now))
                .map(tuple -> new LeaderboardResponse(
                        tuple.getT1(), tuple.getT2(), tuple.getT3(), tuple.getT4(), now));
    }

    /** 拉取单个时间窗的 path 指标并清洗为榜单条目。 */
    private Mono<List<LeaderboardEntry>> fetchRange(String token, long startAt, long endAt) {
        return umamiWebClient.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/websites/{id}/metrics")
                        .queryParam("type", "path")
                        .queryParam("startAt", startAt)
                        .queryParam("endAt", endAt)
                        .queryParam("limit", FETCH_LIMIT)
                        .build(websiteId))
                .header("Authorization", "Bearer " + token)
                .retrieve()
                .bodyToMono(JsonNode.class)
                .map(LeaderboardService::cleanse);
    }

    /**
     * 清洗 Umami 返回的原始 path 指标。
     */
    static List<LeaderboardEntry> cleanse(JsonNode raw) {
        Map<String, Long> merged = new LinkedHashMap<>();
        if (raw != null && raw.isArray()) {
            for (JsonNode item : raw) {
                String path = item.has("x") ? item.get("x").asString() : null;
                long views = item.has("y") ? item.get("y").asLong() : 0L;
                String normalized = normalizePath(path);
                if (normalized == null) {
                    continue;
                }
                merged.merge(normalized, views, Long::sum);
            }
        }
        List<LeaderboardEntry> entries = new ArrayList<>();
        merged.forEach((path, views) -> entries.add(new LeaderboardEntry(path, views)));
        entries.sort((a, b) -> Long.compare(b.views(), a.views()));
        return entries.size() > TOP_LIMIT ? new ArrayList<>(entries.subList(0, TOP_LIMIT)) : entries;
    }

    /**
     * 归一化单个路径。非 {@code /pages/} 下的路径返回 null（被剔除）。
     */
    static String normalizePath(String path) {
        if (path == null || path.isBlank()) {
            return null;
        }
        path = path.trim();
        int hashIdx = path.indexOf('#');
        if (hashIdx != -1) {
            path = path.substring(0, hashIdx);
        }
        int queryIdx = path.indexOf('?');
        if (queryIdx != -1) {
            path = path.substring(0, queryIdx);
        }
        if (!path.startsWith("/pages/") || path.length() <= "/pages/".length()) {
            return null;
        }
        path = path.substring(1);
        if (path.endsWith(".html")) {
            path = path.substring(0, path.length() - 5);
        }
        if (path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        path = path.toLowerCase();
        return path.isBlank() || "pages".equals(path) ? null : path;
    }
}
