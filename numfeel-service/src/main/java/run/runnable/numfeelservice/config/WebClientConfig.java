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
 * 量子随机数与统计代理使用相互独立的 base-url：
 * <ul>
 *   <li>{@code quantumWebClient}：默认 {@code https://cfapi.996.ninja}，公开接口，无 token；</li>
 *   <li>{@code ninjaApiWebClient}：默认旧统计域名 {@code https://api.996.ninja}，
 *       旧域名当前不可用，{@code /counter/*} 接口尚未迁移，保留独立配置与 token。</li>
 * </ul>
 */
@Configuration
public class WebClientConfig {

    @Value("${quantum.base-url:https://cfapi.996.ninja}")
    private String quantumBaseUrl;

    @Value("${ninja.api.base-url:https://api.996.ninja}")
    private String ninjaApiBaseUrl;

    @Value("${umami.base-url:https://umami.runnable.run}")
    private String umamiBaseUrl;

    @Value("${randomorg.base-url:https://www.random.org}")
    private String randomOrgBaseUrl;

    /** 访问 cfapi.996.ninja 的量子随机数客户端（公开无 token；信任全部证书，带超时）。 */
    @Bean
    public WebClient quantumWebClient() {
        return buildTrustAllClient().baseUrl(quantumBaseUrl).build();
    }

    /**
     * 访问旧统计 API api.996.ninja 的客户端（信任全部证书，带超时）。
     * 旧域名当前不可用，counter 接口待迁移，仅保留给统计代理继续携带 X-Api-Token 使用。
     */
    @Bean
    public WebClient ninjaApiWebClient() {
        return buildTrustAllClient().baseUrl(ninjaApiBaseUrl).build();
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
