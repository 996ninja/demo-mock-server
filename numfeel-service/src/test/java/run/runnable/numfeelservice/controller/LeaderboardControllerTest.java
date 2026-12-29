package run.runnable.numfeelservice.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;
import run.runnable.numfeelservice.controller.dto.LeaderboardResponses.LeaderboardEntry;
import run.runnable.numfeelservice.controller.dto.LeaderboardResponses.LeaderboardResponse;
import run.runnable.numfeelservice.service.LeaderboardService;

import java.util.List;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LeaderboardControllerTest {

    private LeaderboardService service;
    private WebTestClient client;

    @BeforeEach
    void setUp() {
        service = mock(LeaderboardService.class);
        client = WebTestClient.bindToController(new LeaderboardController(service)).build();
    }

    @Test
    void getLeaderboard_returnsUnifiedEnvelopeAndCacheControlHeader() {
        LeaderboardResponse response = new LeaderboardResponse(
                List.of(new LeaderboardEntry("pages/dithering", 120)),
                List.of(), List.of(),
                List.of(new LeaderboardEntry("pages/dithering", 999)),
                1_800_000_000_000L);
        when(service.getLeaderboard()).thenReturn(Mono.just(response));

        client.get().uri("/leaderboard")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals(HttpHeaders.CACHE_CONTROL,
                        "public, max-age=300, stale-while-revalidate=3600")
                .expectBody()
                .jsonPath("$.status").isEqualTo(200)
                .jsonPath("$.data.last24Hours[0].path").isEqualTo("pages/dithering")
                .jsonPath("$.data.allTime[0].views").isEqualTo(999)
                .jsonPath("$.data.updatedAt").isEqualTo(1_800_000_000_000L);
    }
}
