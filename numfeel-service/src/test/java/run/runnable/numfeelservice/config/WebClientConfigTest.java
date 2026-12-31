package run.runnable.numfeelservice.config;

import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.support.PropertySourcesPlaceholderConfigurer;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 验证量子与统计 WebClient 使用独立的 base-url 默认值（均默认 cfapi）。
 */
class WebClientConfigTest {

    @Test
    void defaultBaseUrls_useCfapiForQuantumAndStats() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.registerBean(PropertySourcesPlaceholderConfigurer.class);
            context.register(WebClientConfig.class);
            context.refresh();

            WebClientConfig config = context.getBean(WebClientConfig.class);
            assertThat(ReflectionTestUtils.getField(config, "quantumBaseUrl"))
                    .isEqualTo("https://cfapi.996.ninja");
            assertThat(ReflectionTestUtils.getField(config, "ninjaApiBaseUrl"))
                    .isEqualTo("https://cfapi.996.ninja");
            assertThat(context.containsBean("quantumWebClient")).isTrue();
            assertThat(context.containsBean("ninjaApiWebClient")).isTrue();
        }
    }
}
