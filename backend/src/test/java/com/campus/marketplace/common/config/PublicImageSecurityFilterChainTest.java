package com.campus.marketplace.common.config;

import com.campus.marketplace.common.utils.JwtUtil;
import com.campus.marketplace.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.web.ServerProperties;
import org.springframework.context.annotation.*;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.http.HttpMethod;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.context.web.WebAppConfiguration;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import java.util.stream.Stream;
import static org.mockito.Mockito.mock;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** 使用生产 SecurityConfig 与实际过滤链验证静态文件访问边界。 */
@org.springframework.test.context.TestPropertySource(properties={
        "jwt.secret=public-image-security-test-only-secret-key-123456789",
        "jwt.expiration=3600000",
        "jwt.refresh-expiration=604800000"
})
@WebAppConfiguration
@SpringJUnitConfig(PublicImageSecurityFilterChainTest.Config.class)
class PublicImageSecurityFilterChainTest {
    @Autowired WebApplicationContext context;
    MockMvc mvc;
    @BeforeEach void setup(){mvc=MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();}

    static Stream<Arguments> publicReads(){
        return Stream.of("goods","avatars","posts").flatMap(category->Stream.of(HttpMethod.GET,HttpMethod.HEAD)
                .flatMap(method->Stream.of("","/api").map(prefix->Arguments.of(category,method,prefix))));
    }
    @ParameterizedTest @MethodSource("publicReads")
    void anonymousPublicImageReadsReachTheResource(String category,HttpMethod method,String prefix) throws Exception {
        mvc.perform(imageRequest(method,"/uploads/"+category+"/2026/10/19/photo.png",prefix)).andExpect(status().isOk());
    }
    static Stream<Arguments> protectedReads(){
        return Stream.of("general","messages","reviews","goods-private").flatMap(category->Stream.of(HttpMethod.GET,HttpMethod.HEAD).map(method->Arguments.of(category,method)));
    }
    @ParameterizedTest @MethodSource("protectedReads")
    void anonymousEvidenceChatAndOtherDirectoriesStayProtected(String category,HttpMethod method) throws Exception {
        mvc.perform(imageRequest(method,"/uploads/"+category+"/photo.png","/api")).andExpect(status().isUnauthorized());
    }
    static Stream<Arguments> writes(){
        return Stream.of("goods","avatars","posts").flatMap(category->Stream.of(HttpMethod.POST,HttpMethod.PUT,HttpMethod.PATCH,HttpMethod.DELETE).map(method->Arguments.of(category,method)));
    }
    @ParameterizedTest @MethodSource("writes")
    void anonymousWritesAreNotAllowedByTheImageRule(String category,HttpMethod method) throws Exception {
        mvc.perform(imageRequest(method,"/uploads/"+category+"/photo.png","/api")).andExpect(status().isUnauthorized());
    }
    @Test void uploadEndpointStillRequiresAuthentication() throws Exception {
        mvc.perform(imageRequest(HttpMethod.POST,"/files/upload","/api")).andExpect(status().isUnauthorized());
    }
    @Test void authenticatedEvidenceReadStillWorks() throws Exception {
        mvc.perform(imageRequest(HttpMethod.GET,"/uploads/general/evidence.png","/api").with(user("buyer").roles("USER"))).andExpect(status().isOk());
    }
    @Test void crossOriginHeadForPublicImagesRemainsAllowed() throws Exception {
        mvc.perform(imageRequest(HttpMethod.HEAD,"/uploads/goods/photo.png","/api").header("Origin","http://localhost:8220")).andExpect(status().isOk());
    }
    private MockHttpServletRequestBuilder imageRequest(HttpMethod method,String path,String contextPath){
        var builder=request(method,contextPath+path).servletPath(path);
        if(!contextPath.isEmpty()) builder.contextPath(contextPath);
        return builder;
    }
    @RestController static class ResourceProbe {
        @RequestMapping("/uploads/**") public String resource(){return "image-resource";}
    }
    @Configuration @EnableWebMvc
    @Import({SecurityConfig.class,JwtAuthenticationFilter.class,JwtAuthenticationEntryPoint.class,JwtAccessDeniedHandler.class,ResourceProbe.class})
    static class Config {
        @Bean ServerProperties serverProperties(){var properties=new ServerProperties();properties.getServlet().setContextPath("/api");return properties;}
        @Bean JwtUtil jwtUtil(){return mock(JwtUtil.class);}
        @Bean UserRepository userRepository(){return mock(UserRepository.class);}
        @Bean @SuppressWarnings("unchecked") RedisTemplate<String,Object> redisTemplate(){return mock(RedisTemplate.class);}
        @Bean UserDetailsService userDetailsService(){return new InMemoryUserDetailsManager(User.withUsername("fixture").password("{noop}unused").roles("USER").build());}
    }
}
