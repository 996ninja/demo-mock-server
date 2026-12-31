package run.runnable.numfeelservice.config;

import io.netty.handler.ssl.SslContextBuilder;
import io.netty.handler.ssl.util.InsecureTrustManagerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.netty.http.client.HttpClient;

import java.time.Duration;

/**
 * 反应式 WebClient 配置。
 * <p>
 * 旧版 Vert.x 用 {@code setTrustAll(true)} 访问上游 API，这里保持等价行为。
 * 统计计数已改为服务内部 MySQL 实现，不再需要访问上游 count API；
 * 这里仅保留量子随机数、Umami 与 random.org 客户端。
 */
@Configuration
public class WebClientConfig {

    @Value("${quantum.base-url:https://cfapi.996.ninja}")
    private String quantumBaseUrl;

    @Value("${umami.base-url:https://umami.runnable.run}")
    private String umamiBaseUrl;

    @Value("${randomorg.base-url:https://www.random.org}")
    private String randomOrgBaseUrl;

    /** 访问 cfapi.996.ninja 的量子随机数客户端（公开无 token；信任全部证书，带超时）。 */
    @Bean
    public WebClient quantumWebClient() {
        return buildTrustAllClient().baseUrl(quantumBaseUrl).build();
    }

    /** 访问 Umami 统计后台的客户端（信任全部证书，带超时）。 */
    @Bean
    public WebClient umamiWebClient() {
        return buildTrustAllClient().baseUrl(umamiBaseUrl).build();
    }

    /** 访问 random.org 大气噪声熵源的客户端（信任全部证书，带超时）。 */
    @Bean
    public WebClient randomOrgWebClient() {
        return buildTrustAllClient().baseUrl(randomOrgBaseUrl).build();
    }

    private WebClient.Builder buildTrustAllClient() {
        HttpClient httpClient = HttpClient.create()
                .responseTimeout(Duration.ofSeconds(30))
                .secure(spec -> {
                    try {
                        spec.sslContext(SslContextBuilder.forClient()
                                .trustManager(InsecureTrustManagerFactory.INSTANCE)
                                .build());
                    } catch (Exception e) {
                        throw new IllegalStateException("Failed to build SSL context", e);
                    }
                });
        return WebClient.builder()
                .clientConnector(new ReactorClientHttpConnector(httpClient));
    }
}
