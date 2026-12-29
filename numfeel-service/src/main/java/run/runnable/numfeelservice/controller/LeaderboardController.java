package run.runnable.numfeelservice.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;
import run.runnable.numfeelservice.controller.dto.LeaderboardResponses.LeaderboardResponse;
import run.runnable.numfeelservice.service.LeaderboardService;
import run.runnable.numfeelservice.web.ApiResponse;
import tools.jackson.databind.JsonNode;

import java.util.List;

/**
 * Demo 热门排行榜接口。
 * <p>
 * {@code GET /leaderboard} 返回近 24 小时 / 近 7 天 / 近 30 天 / 历史总榜四个口径的热门 demo 列表。
 * 数据由 {@link LeaderboardService} 以 stale-while-revalidate 内存快照提供，响应带 Cache-Control。
 */
@RestController
public class LeaderboardController {

    private static final Logger log = LoggerFactory.getLogger(LeaderboardController.class);
    /** 浏览器 / CDN 短缓存 5 分钟，并允许在后台刷新的 1 小时内继续返回旧快照。 */
    private static final String CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=3600";

    private final LeaderboardService leaderboardService;

    public LeaderboardController(LeaderboardService leaderboardService) {
        this.leaderboardService = leaderboardService;
    }

    /**
     * 获取热门排行榜。
     *
     * @return 统一包裹的排行榜数据 {@code {"status":200,"data":{...}}}
     */
    @GetMapping(value = "/leaderboard", produces = MediaType.APPLICATION_JSON_VALUE)
    public Mono<ResponseEntity<JsonNode>> getLeaderboard() {
        return leaderboardService.getLeaderboard()
                .map(ApiResponse::ok)
                // 兜底：服务内部已返回空榜单结构，这里防止异常路径破坏响应契约
                .onErrorResume(err -> {
                    log.warn("Leaderboard fetch failed: {}", err.getMessage());
                    return Mono.just(ApiResponse.ok(
                            new LeaderboardResponse(List.of(), List.of(), List.of(), List.of(), 0L)));
                })
                .map(resp -> ResponseEntity.ok()
                        .contentType(MediaType.APPLICATION_JSON)
                        .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL)
                        .body(resp.getBody()));
    }
}
