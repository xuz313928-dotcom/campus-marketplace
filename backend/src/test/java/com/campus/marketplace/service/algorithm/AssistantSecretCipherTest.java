package com.campus.marketplace.service.algorithm;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.*;
import java.nio.file.*;
import static org.assertj.core.api.Assertions.*;
class AssistantSecretCipherTest {
    @TempDir(cleanup=CleanupMode.NEVER) Path directory;
    @Test void authenticatedEncryptionUsesDifferentNonceAndRoundTrips(){
        var cipher=new AssistantSecretCipher(directory.resolve("master.key").toString());
        String a=cipher.encrypt("unit-private-credential"),b=cipher.encrypt("unit-private-credential");
        assertThat(a).doesNotContain("unit-private-credential").isNotEqualTo(b);
        assertThat(cipher.decrypt(a)).isEqualTo("unit-private-credential");
        assertThat(Files.exists(directory.resolve("master.key"))).isTrue();
    }
    @Test void sameMasterFileWorksAfterServiceRecreation(){
        String path=directory.resolve("master.key").toString();
        String encoded=new AssistantSecretCipher(path).encrypt("restart-unit-credential");
        assertThat(new AssistantSecretCipher(path).decrypt(encoded)).isEqualTo("restart-unit-credential");
    }
    @Test void tamperingDoesNotReturnCiphertextOrPlaintext(){
        var cipher=new AssistantSecretCipher(directory.resolve("master.key").toString());
        String value=cipher.encrypt("private-unit-value");
        String[] parts=value.split(":");byte[] payload=java.util.Base64.getDecoder().decode(parts[2]);payload[0]^=1;
        String changed=parts[0]+":"+parts[1]+":"+java.util.Base64.getEncoder().encodeToString(payload);
        assertThatThrownBy(()->cipher.decrypt(changed)).isInstanceOf(IllegalStateException.class)
            .hasMessage("AI密钥无法解密，请恢复服务端主密钥或重新填写密钥");
    }
    @Test void missingMasterDoesNotRegenerateOneDuringDecryption(){
        String encoded=new AssistantSecretCipher(directory.resolve("original.key").toString()).encrypt("unit-secret");
        Path missing=directory.resolve("missing.key");
        assertThatThrownBy(()->new AssistantSecretCipher(missing.toString()).decrypt(encoded)).isInstanceOf(IllegalStateException.class);
        assertThat(Files.exists(missing)).isFalse();
    }
    @Test void differentMasterCannotDecryptExistingSecret(){
        var first=new AssistantSecretCipher(directory.resolve("one.key").toString());
        var second=new AssistantSecretCipher(directory.resolve("two.key").toString());second.encrypt("other-secret");
        assertThatThrownBy(()->second.decrypt(first.encrypt("unit-secret"))).isInstanceOf(IllegalStateException.class);
    }
}
