package run.runnable.numfeelservice.controller;

import tools.jackson.databind.JsonNode;
import run.runnable.numfeelservice.controller.dto.UtilityRequests.StatsProxyQuery;
import run.runnable.numfeelservice.service.CounterService;
import run.runnable.numfeelservice.web.ApiException;
import run.runnable.numfeelservice.web.ApiResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * 统计接口：内部计数（MySQL {@code counters} 表），不再转发上游 cfapi。
 * GET/POST /stats?action=incr|get|getAll&key=...&n=...
 */
@RestController
public class StatsProxyController {

    private static final Logger log = LoggerFactory.getLogger(StatsProxyController.class);

    private final CounterService counterService;

    public StatsProxyController(CounterService counterService) {
        this.counterService = counterService;
    }

    @GetMapping(value = "/stats", produces = MediaType.APPLICATION_JSON_VALUE)
    public Mono<ResponseEntity<JsonNode>> getStats(@ModelAttribute StatsProxyQuery query) {
        return dispatch(query == null ? null : query.action(),
                query == null ? null : query.key(),
                query == null ? null : query.n());
    }

    @PostMapping(value = "/stats", produces = MediaType.APPLICATION_JSON_VALUE)
    public Mono<ResponseEntity<JsonNode>> postStats(@ModelAttribute StatsProxyQuery query) {
        return dispatch(query == null ? null : query.action(),
                query == null ? null : query.key(),
                query == null ? null : query.n());
    }

    private Mono<ResponseEntity<JsonNode>> dispatch(String action, String key, String n) {
        if (action == null) {
            return Mono.just(error(400, "Missing action parameter"));
        }
        return switch (action) {
            case "incr" -> counterService.increment(key, n)
                    .map(ApiResponse::ok)
                    .onErrorResume(err -> Mono.just(errorResponse(err)));
            case "get" -> counterService.get(key)
                    .map(ApiResponse::ok)
                    .onErrorResume(err -> Mono.just(errorResponse(err)));
            case "getAll" -> counterService.getAll()
                    .map(ApiResponse::ok)
                    .onErrorResume(err -> Mono.just(errorResponse(err)));
            default -> Mono.just(error(400, "Invalid action: " + action));
        };
    }

    private ResponseEntity<JsonNode> errorResponse(Throwable err) {
        if (err instanceof ApiException apiException) {
            return error(apiException.status(), apiException.getMessage());
        }
        log.warn("Counter operation failed: {}", err.getMessage());
        return error(500, err.getMessage() != null ? err.getMessage() : "Internal error");
    }

    private ResponseEntity<JsonNode> error(int status, String message) {
        return ApiResponse.error(status, message);
    }
}
