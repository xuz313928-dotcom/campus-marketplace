package com.campus.marketplace.service.knowledge;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import static org.assertj.core.api.Assertions.*;

class KnowledgeRuntimeClientTest {
    HttpServer server;String address;final ObjectMapper json=new ObjectMapper();
    @BeforeEach void setup()throws Exception{server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);address="http://127.0.0.1:"+server.getAddress().getPort();server.start();}
    @AfterEach void cleanup(){server.stop(0);}
    KnowledgeRuntimeClient client(){return new KnowledgeRuntimeClient(address,"local-test-token",json);}
    void respond(String path,String content){server.createContext(path,exchange->{if(!"local-test-token".equals(exchange.getRequestHeaders().getFirst("X-Knowledge-Token"))){exchange.sendResponseHeaders(403,-1);exchange.close();return;}byte[] bytes=content.getBytes(StandardCharsets.UTF_8);exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();});}
    @Test void localHttpContractAuthenticatesAndValidatesHealthIndexAndSearch(){
        respond("/health","{\"ready\":true,\"engine\":\"QDRANT\",\"model\":\"local-model\",\"dimensions\":512,\"collection\":\"knowledge\",\"pointCount\":1}");
        respond("/index","{\"indexedChunks\":1,\"model\":\"local-model\",\"dimensions\":512}");
        respond("/search","{\"hits\":[{\"documentId\":7,\"generation\":\"generation-1\",\"chunkNo\":0,\"score\":0.8}],\"model\":\"local-model\",\"dimensions\":512}");
        var client=client();assertThat(client.health().ready()).isTrue();assertThat(client.index(7L,"generation-1",List.of(new KnowledgeDtos.Chunk(0,"indexed-text",null))).indexedChunks()).isEqualTo(1);
        assertThat(client.search("question",3,List.of(new KnowledgeRuntimeClient.Generation(7L,"generation-1")))).containsExactly(new KnowledgeRuntimeClient.Match(7L,"generation-1",0,0.8));
    }
    @Test void absentTokenNeverContactsTheService(){
        AtomicInteger requests=new AtomicInteger();server.createContext("/health",exchange->{requests.incrementAndGet();exchange.sendResponseHeaders(500,-1);exchange.close();});
        assertThat(new KnowledgeRuntimeClient(address,"",json).health().ready()).isFalse();assertThat(requests).hasValue(0);
    }
    @Test void deploymentUrlMustNotPointToPublicOrCredentialBearingEndpoints(){
        for(String url:List.of("https://example.com","http://example.com:8230","http://user:secret@127.0.0.1:8230","http://127.0.0.1:8230/?token=secret","http://127.0.0.1:8230/path"))
            assertThatThrownBy(()->new KnowledgeRuntimeClient(url,"token",json)).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void partialIndexAndMalformedHitsAreRejectedWithSanitizedErrors(){
        respond("/index","{\"indexedChunks\":0,\"model\":\"local-model\",\"dimensions\":512}");respond("/search","{\"hits\":[{\"documentId\":7,\"generation\":\"one\",\"chunkNo\":0,\"score\":\"private-runtime-body\"}]}");
        assertThatThrownBy(()->client().index(7L,"one",List.of(new KnowledgeDtos.Chunk(0,"text",null)))).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(()->client().search("question",3,List.of(new KnowledgeRuntimeClient.Generation(7L,"one")))).isInstanceOf(IllegalStateException.class).hasMessageNotContaining("private-runtime-body");
    }
    @Test void responseSizeIsBoundedDuringTransfer(){
        respond("/health","{\"padding\":\""+"a".repeat(2*1024*1024)+"\"}");assertThat(client().health().ready()).isFalse();
    }
}
