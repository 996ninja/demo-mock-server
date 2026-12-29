package run.runnable.numfeelservice.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.ExchangeFunction;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;
import run.runnable.numfeelservice.controller.dto.LeaderboardResponses.LeaderboardEntry;
import run.runnable.numfeelservice.controller.dto.LeaderboardResponses.LeaderboardResponse;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class LeaderboardServiceTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private StubUmamiExchange dispatcher;
    private AtomicLong now;
    private LeaderboardService service;

    @BeforeEach
    void setUp() {
        dispatcher = new StubUmamiExchange();
        now = new AtomicLong(1_800_000_000_000L);
        service = newService(Duration.ofSeconds(2), Duration.ofMillis(20), Duration.ofMinutes(15));
    }

    private LeaderboardService newService(Duration timeout, Duration backoff, Duration freshness) {
        WebClient client = WebClient.builder()
                .baseUrl("http://umami.test")
                .exchangeFunction(dispatcher)
                .build();
        return new LeaderboardService(client, "website-id", "umami-user", "umami-pass",
                timeout, backoff, freshness, now::get);
    }

    private JsonNode json(String s) {
        return MAPPER.readTree(s);
    }

    /** 可切换正常 / 失败 / 挂起响应的 Umami ExchangeFunction 模拟。 */
    private static class StubUmamiExchange implements ExchangeFunction {
        final AtomicBoolean fail = new AtomicBoolean(false);
        final AtomicBoolean hang = new AtomicBoolean(false);
        final AtomicInteger requests = new AtomicInteger();
        final AtomicInteger loginRequests = new AtomicInteger();

        @Override
        public Mono<ClientResponse> exchange(org.springframework.web.reactive.function.client.ClientRequest request) {
            requests.incrementAndGet();
            String url = request.url().toString();
            if (url.contains("/api/auth/login")) {
                loginRequests.incrementAndGet();
            }
            if (hang.get()) {
                return Mono.never();
            }
            if (fail.get()) {
                return Mono.just(ClientResponse.create(HttpStatus.INTERNAL_SERVER_ERROR)
                        .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                        .body("{\"error\":\"upstream down\"}")
                        .build());
            }
            if (url.contains("/api/auth/login")) {
                return Mono.just(jsonResponse("{\"token\":\"test-token\"}"));
            }
            if (url.contains("/metrics")) {
                return Mono.just(jsonResponse("[{\"x\":\"/pages/dithering/\",\"y\":120},"
                        + "{\"x\":\"/pages/wealth-button-paradox/\",\"y\":80}]"));
            }
            return Mono.just(ClientResponse.create(HttpStatus.NOT_FOUND).build());
        }

        private ClientResponse jsonResponse(String body) {
            return ClientResponse.create(HttpStatus.OK)
                    .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                    .body(body)
                    .build();
        }
    }

    @Test
    void getLeaderboard_withSnapshot_returnsImmediatelyWithoutUpstreamCall() {
        LeaderboardResponse warmed = service.refreshLeaderboard().block();
        assertNotNull(warmed);
        assertEquals(2, warmed.allTime().size());
        assertTrue(warmed.updatedAt() > 0);
        int requestsAfterWarm = dispatcher.requests.get();

        long startNanos = System.nanoTime();
        LeaderboardResponse served = service.getLeaderboard().block();
        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos);

        assertNotNull(served);
        assertEquals(warmed.updatedAt(), served.updatedAt());
        assertEquals(2, served.last24Hours().size());
        assertEquals("pages/dithering", served.allTime().get(0).path());
        assertEquals(requestsAfterWarm, dispatcher.requests.get(),
                "fresh snapshot must not call Umami again");
        assertTrue(elapsedMs < 500, "snapshot response should be immediate, took " + elapsedMs + "ms");
    }

    @Test
    void refreshLeaderboard_whenUpstreamFails_keepsPreviousSnapshot() {
        LeaderboardResponse warmed = service.refreshLeaderboard().block();
        assertNotNull(warmed);
        long originalUpdatedAt = warmed.updatedAt();
        assertEquals(2, warmed.allTime().size());

        dispatcher.fail.set(true);
        LeaderboardResponse refreshed = service.refreshLeaderboard().block();

        assertNotNull(refreshed);
        assertEquals(originalUpdatedAt, refreshed.updatedAt(), "failed refresh must keep old snapshot");
        assertEquals(2, refreshed.allTime().size());
        assertEquals("pages/dithering", refreshed.allTime().get(0).path());

        LeaderboardResponse served = service.getLeaderboard().block();
        assertNotNull(served);
        assertEquals(originalUpdatedAt, served.updatedAt());
        assertEquals(2, served.last24Hours().size());
    }

    @Test
    void coldStart_timeoutIsBoundedAndRetriesAtMostOnce() {
        dispatcher.hang.set(true);
        LeaderboardService shortTimeoutService = newService(
                Duration.ofMillis(120), Duration.ofMillis(10), Duration.ofMinutes(15));

        long startNanos = System.nanoTime();
        LeaderboardResponse response = shortTimeoutService.getLeaderboard()
                .block(Duration.ofSeconds(5));
        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos);

        assertNotNull(response);
        assertTrue(response.last24Hours().isEmpty());
        assertTrue(response.last7Days().isEmpty());
        assertTrue(response.last30Days().isEmpty());
        assertTrue(response.allTime().isEmpty());
        assertEquals(0L, response.updatedAt());
        assertTrue(elapsedMs < 2000, "cold start timeout must be bounded, took " + elapsedMs + "ms");
        assertEquals(2, dispatcher.loginRequests.get(),
                "cold start should make at most 1 retry (2 total attempts)");
    }

    @Test
    void normalizePathNormalizesLeadingSlashTrailingSlashAndHtml() {
        assertEquals("pages/wealth-button-paradox",
                LeaderboardService.normalizePath("/pages/wealth-button-paradox"));
        assertEquals("pages/dithering",
                LeaderboardService.normalizePath("/pages/dithering/"));
        assertEquals("pages/coin-flip-probability",
                LeaderboardService.normalizePath("/pages/coin-flip-probability.html"));
    }

    @Test
    void normalizePathStripsHashAndQuery() {
        assertEquals("pages/dithering",
                LeaderboardService.normalizePath("/pages/dithering/#google_vignette"));
        assertEquals("pages/browser-fingerprint",
                LeaderboardService.normalizePath("/pages/browser-fingerprint?utm=x"));
    }

    @Test
    void normalizePathRejectsHomeAndNonPages() {
        assertNull(LeaderboardService.normalizePath("/"));
        assertNull(LeaderboardService.normalizePath("/leaderboard/"));
        assertNull(LeaderboardService.normalizePath("/pages/"));
        assertNull(LeaderboardService.normalizePath(null));
        assertNull(LeaderboardService.normalizePath(""));
    }

    @Test
    void cleanseExcludesHomeAndSortsDescending() {
        JsonNode raw = json("""
                [
                  {"x":"/pages/a","y":100},
                  {"x":"/","y":9999},
                  {"x":"/pages/b","y":300},
                  {"x":"/pages/c","y":200}
                ]
                """);
        List<LeaderboardEntry> result = LeaderboardService.cleanse(raw);
        assertEquals(3, result.size());
        assertEquals("pages/b", result.get(0).path());
        assertEquals(300, result.get(0).views());
        assertEquals("pages/c", result.get(1).path());
        assertEquals("pages/a", result.get(2).path());
    }

    @Test
    void cleanseMergesDuplicatePathsAfterNormalization() {
        JsonNode raw = json("""
                [
                  {"x":"/pages/dithering","y":101},
                  {"x":"/pages/dithering/","y":204},
                  {"x":"/pages/dithering/#google_vignette","y":235},
                  {"x":"/pages/dithering.html","y":99},
                  {"x":"/pages/other","y":50}
                ]
                """);
        List<LeaderboardEntry> result = LeaderboardService.cleanse(raw);
        assertEquals(2, result.size());
        assertEquals("pages/dithering", result.get(0).path());
        assertEquals(639, result.get(0).views());
    }

    @Test
    void cleanseHandlesEmptyOrNull() {
        assertTrue(LeaderboardService.cleanse(null).isEmpty());
        assertTrue(LeaderboardService.cleanse(json("[]")).isEmpty());
    }

    @Test
    void cleanseCapsAtTwentyEntries() {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < 30; i++) {
            if (i > 0) sb.append(',');
            sb.append("{\"x\":\"/pages/p").append(i).append("\",\"y\":").append(i).append('}');
        }
        sb.append(']');
        List<LeaderboardEntry> result = LeaderboardService.cleanse(json(sb.toString()));
        assertEquals(20, result.size());
        // 最高的 y=29 应排第一
        assertEquals("pages/p29", result.get(0).path());
    }
}

