package run.runnable.numfeelservice.config;

import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.support.PropertySourcesPlaceholderConfigurer;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 验证量子随机数 WebClient 默认 base-url；统计代理已改内部实现，不再注册上游统计客户端。
 */
class WebClientConfigTest {

    @Test
    void defaultBaseUrls_quantumUsesCfapi_andNinjaApiClientRemoved() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.registerBean(PropertySourcesPlaceholderConfigurer.class);
            context.register(WebClientConfig.class);
            context.refresh();

            WebClientConfig config = context.getBean(WebClientConfig.class);
            assertThat(ReflectionTestUtils.getField(config, "quantumBaseUrl"))
                    .isEqualTo("https://cfapi.996.ninja");
            assertThat(context.containsBean("quantumWebClient")).isTrue();
            assertThat(context.containsBean("ninjaApiWebClient")).isFalse();
            assertThat(context.containsBean("umamiWebClient")).isTrue();
            assertThat(context.containsBean("randomOrgWebClient")).isTrue();
        }
    }
}
