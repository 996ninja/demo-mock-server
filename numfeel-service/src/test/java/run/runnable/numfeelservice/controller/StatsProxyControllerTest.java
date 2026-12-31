package run.runnable.numfeelservice.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;
import run.runnable.numfeelservice.controller.dto.UtilityResponses.StatsProxyGetAllResponse;
import run.runnable.numfeelservice.service.CounterService;
import run.runnable.numfeelservice.web.ApiException;
import run.runnable.numfeelservice.web.GlobalExceptionHandler;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * StatsProxyController HTTP 层测试，mock CounterService。
 */
class StatsProxyControllerTest {

    private CounterService mockService;
    private WebTestClient client;

    @BeforeEach
    void setUp() {
        mockService = mock(CounterService.class);
        client = WebTestClient.bindToController(new StatsProxyController(mockService))
                .controllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void handleGetAll_returns_aggregated_data() {
        when(mockService.getAll()).thenReturn(Mono.just(new StatsProxyGetAllResponse(150, 30, 5)));

        client.get().uri("/stats?action=getAll")
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.status").isEqualTo(200)
                .jsonPath("$.data.players").isEqualTo(150)
                .jsonPath("$.data.bankrupt").isEqualTo(30)
                .jsonPath("$.data.billionaire").isEqualTo(5);
    }

    @Test
    void handleGet_valid_key_returns_data() {
        when(mockService.get("wealth-btn-players")).thenReturn(Mono.just(42L));

        client.get().uri("/stats?action=get&key=wealth-btn-players")
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.status").isEqualTo(200)
                .jsonPath("$.data").isEqualTo(42);
    }

    @Test
    void handleGet_invalid_key_returns_400() {
        when(mockService.get("invalid-key")).thenReturn(Mono.error(ApiException.badRequest("Invalid key")));

        client.get().uri("/stats?action=get&key=invalid-key")
                .exchange()
                .expectStatus().isEqualTo(400)
                .expectBody()
                .jsonPath("$.status").isEqualTo(400)
                .jsonPath("$.message").isEqualTo("Invalid key");
    }

    @Test
    void handleGet_missing_key_returns_400() {
        when(mockService.get(any())).thenReturn(Mono.error(ApiException.badRequest("Invalid key")));

        client.get().uri("/stats?action=get")
                .exchange()
                .expectStatus().isEqualTo(400);
    }

    @Test
    void handleIncr_returns_ok() {
        when(mockService.increment("wealth-btn-players", "1")).thenReturn(Mono.just(151L));

        client.post().uri("/stats?action=incr&key=wealth-btn-players&n=1")
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.status").isEqualTo(200)
                .jsonPath("$.data").isEqualTo(151);
    }

    @Test
    void handleIncr_invalid_key_returns_400() {
        when(mockService.increment("bad-key", null)).thenReturn(Mono.error(ApiException.badRequest("Invalid key")));

        client.post().uri("/stats?action=incr&key=bad-key")
                .exchange()
                .expectStatus().isEqualTo(400);
    }

    @Test
    void handleIncr_invalid_n_returns_400() {
        when(mockService.increment("wealth-btn-players", "10001"))
                .thenReturn(Mono.error(ApiException.badRequest("Invalid n")));

        client.post().uri("/stats?action=incr&key=wealth-btn-players&n=10001")
                .exchange()
                .expectStatus().isEqualTo(400);
    }

    @Test
    void dispatch_missing_action_returns_400() {
        client.get().uri("/stats")
                .exchange()
                .expectStatus().isEqualTo(400);
    }

    @Test
    void dispatch_invalid_action_returns_400() {
        client.get().uri("/stats?action=delete")
                .exchange()
                .expectStatus().isEqualTo(400);
    }

    @Test
    void handleGetAll_service_error_returns_500() {
        when(mockService.getAll()).thenReturn(Mono.error(new RuntimeException("DB down")));

        client.get().uri("/stats?action=getAll")
                .exchange()
                .expectStatus().isEqualTo(500)
                .expectBody()
                .jsonPath("$.status").isEqualTo(500);
    }
}
