package com.campus.marketplace.service.algorithm;
import org.junit.jupiter.api.Test;
import java.net.*;
import static org.assertj.core.api.Assertions.*;
class ModelEndpointPolicyTest {
    private static InetAddress address(String ip){try{return InetAddress.getByName(ip);}catch(Exception ex){throw new IllegalArgumentException(ex);}}
    @Test void rejectsNonHttpsCredentialsQueriesAndNonstandardPorts(){
        for(String value:new String[]{"http://public.example/v1/chat/completions","https://u:p@public.example/v1/chat/completions","https://public.example/v1?key=private","https://public.example:8220/v1","https://public.example/","file:///secret"})
            assertThat(ModelEndpointPolicy.validSyntax(value)).as(value).isFalse();
    }
    @Test void rejectsPrivateLoopbackLinkLocalAndCarrierGradeNat(){
        for(String ip:new String[]{"127.0.0.1","10.0.0.1","172.16.0.1","192.168.1.1","169.254.169.254","100.64.0.1","::1","fc00::1","fe80::1"}){
            var policy=new ModelEndpointPolicy(h->new InetAddress[]{address(ip)});
            assertThat(policy.permits("https://model.example/v1/chat/completions")).as(ip).isFalse();
        }
    }
    @Test void rejectsMixedPublicAndPrivateDnsAnswers(){
        var policy=new ModelEndpointPolicy(h->new InetAddress[]{address("8.8.8.8"),address("127.0.0.1")});
        assertThat(policy.permits("https://model.example/v1/chat/completions")).isFalse();
    }
    @Test void publicHttpsEndpointIsPermittedWithoutFollowingRedirects(){
        var policy=new ModelEndpointPolicy(h->new InetAddress[]{address("8.8.8.8")});
        assertThat(policy.permits("https://model.example/v1/chat/completions")).isTrue();
        assertThat(policy.permits("https://localhost/v1/chat/completions")).isFalse();
    }
    @Test void unresolvedNameIsNotTreatedAsPublic(){
        assertThat(new ModelEndpointPolicy(h->new InetAddress[0]).permits("https://missing.example/v1")).isFalse();
    }
}
