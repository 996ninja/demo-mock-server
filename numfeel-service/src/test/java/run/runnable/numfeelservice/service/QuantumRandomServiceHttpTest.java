package run.runnable.numfeelservice.service;

import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.test.StepVerifier;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 通过 MockWebServer 验证量子上游的真实请求路径、query 参数、分批方式与无鉴权头。
 */
class QuantumRandomServiceHttpTest {

    private MockWebServer server;
    private QuantumRandomService service;

    @BeforeEach
    void setUp() throws IOException {
        server = new MockWebServer();
        server.start();
        WebClient quantumClient = WebClient.builder().baseUrl(server.url("/").toString()).build();
        WebClient randomOrgClient = WebClient.builder().baseUrl(server.url("/").toString()).build();
        service = new QuantumRandomService(quantumClient, randomOrgClient);
    }

    @AfterEach
    void tearDown() throws IOException {
        server.shutdown();
    }

    private MockResponse jsonResponse(int count) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < count; i++) {
            if (i > 0) sb.append(',');
            sb.append(i % 256);
        }
        sb.append(']');
        return new MockResponse()
                .setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(sb.toString());
    }

    private void assertNoAuthHeader(RecordedRequest req) {
        assertThat(req.getHeader("X-Api-Token")).isNull();
        assertThat(req.getHeader("Authorization")).isNull();
    }

    @Test
    void fetchQuantum_requests_expected_path_query_and_sends_no_auth_header() throws Exception {
        server.enqueue(jsonResponse(2000));

        StepVerifier.create(service.bytes(2000, "quantum"))
                .assertNext(e -> {
                    assertThat(e.source()).isEqualTo("quantum");
                    assertThat(e.degraded()).isFalse();
                    assertThat(e.bytes()).hasSize(2000);
                    assertThat(e.provider()).isEqualTo("LfD QRNG (cfapi.996.ninja)");
                })
                .verifyComplete();

        RecordedRequest req = server.takeRequest();
        assertThat(req.getMethod()).isEqualTo("GET");
        assertThat(req.getRequestUrl().encodedPath()).isEqualTo("/random/numbers");
        assertThat(req.getRequestUrl().queryParameter("count")).isEqualTo("2000");
        assertThat(req.getRequestUrl().queryParameter("min")).isEqualTo("0");
        assertThat(req.getRequestUrl().queryParameter("max")).isEqualTo("255");
        assertNoAuthHeader(req);
        assertThat(server.getRequestCount()).isEqualTo(1);
    }

    @Test
    void bytes_count_over_2000_fetches_batches_of_at_most_2000() throws Exception {
        server.enqueue(jsonResponse(2000));
        server.enqueue(jsonResponse(1000));

        StepVerifier.create(service.bytes(3000, "quantum"))
                .assertNext(e -> {
                    assertThat(e.source()).isEqualTo("quantum");
                    assertThat(e.degraded()).isFalse();
                    assertThat(e.bytes()).hasSize(3000);
                })
                .verifyComplete();

        RecordedRequest first = server.takeRequest();
        assertThat(first.getRequestUrl().encodedPath()).isEqualTo("/random/numbers");
        assertThat(first.getRequestUrl().queryParameter("count")).isEqualTo("2000");
        assertThat(first.getRequestUrl().queryParameter("min")).isEqualTo("0");
        assertThat(first.getRequestUrl().queryParameter("max")).isEqualTo("255");
        assertNoAuthHeader(first);

        RecordedRequest second = server.takeRequest();
        assertThat(second.getRequestUrl().encodedPath()).isEqualTo("/random/numbers");
        assertThat(second.getRequestUrl().queryParameter("count")).isEqualTo("1000");
        assertThat(second.getRequestUrl().queryParameter("min")).isEqualTo("0");
        assertThat(second.getRequestUrl().queryParameter("max")).isEqualTo("255");
        assertNoAuthHeader(second);
        assertThat(server.getRequestCount()).isEqualTo(2);
    }

    @Test
    void bytes_count_over_2000_batch_failure_degrades_to_secure() throws Exception {
        server.enqueue(jsonResponse(2000));
        server.enqueue(new MockResponse().setResponseCode(500).setBody("batch down"));
        server.enqueue(new MockResponse().setResponseCode(500).setBody("random.org down"));

        StepVerifier.create(service.bytes(3000, "quantum"))
                .assertNext(e -> {
                    assertThat(e.source()).isEqualTo("secure");
                    assertThat(e.degraded()).isTrue();
                    assertThat(e.bytes()).hasSize(3000);
                })
                .verifyComplete();

        assertThat(server.takeRequest().getRequestUrl().encodedPath()).isEqualTo("/random/numbers");
        assertThat(server.takeRequest().getRequestUrl().encodedPath()).isEqualTo("/random/numbers");
        assertThat(server.takeRequest().getRequestUrl().encodedPath()).isEqualTo("/integers/");
    }
}
