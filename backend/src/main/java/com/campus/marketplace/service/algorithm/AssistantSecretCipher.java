package com.campus.marketplace.service.algorithm;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.nio.file.attribute.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.*;
@Component
public class AssistantSecretCipher {
    private static final SecureRandom RANDOM=new SecureRandom();
    private static final byte[] AAD="campus-assistant-api-key-v1".getBytes(StandardCharsets.UTF_8);
    private final Path keyPath;
    public AssistantSecretCipher(@Value("${marketplace.algorithms.credential-key-file:.runtime/algorithm/assistant-master.key}") String path){keyPath=Path.of(path).toAbsolutePath().normalize();}
    public String encrypt(String value){
        if(value==null||value.isBlank())return null;
        try{
            byte[] iv=new byte[12];RANDOM.nextBytes(iv);
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,new SecretKeySpec(masterKey(true),"AES"),new GCMParameterSpec(128,iv));cipher.updateAAD(AAD);
            return "gcm1:"+Base64.getEncoder().encodeToString(iv)+":"+Base64.getEncoder().encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        }catch(Exception ex){throw new IllegalStateException("AI密钥加密失败，配置未保存");}
    }
    public String decrypt(String value){
        if(value==null||value.isBlank())return "";
        try{
            String[] parts=value.split(":",-1);if(parts.length!=3||!parts[0].equals("gcm1"))throw new IllegalArgumentException();
            byte[] iv=Base64.getDecoder().decode(parts[1]);if(iv.length!=12)throw new IllegalArgumentException();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,new SecretKeySpec(masterKey(false),"AES"),new GCMParameterSpec(128,iv));cipher.updateAAD(AAD);
            return new String(cipher.doFinal(Base64.getDecoder().decode(parts[2])),StandardCharsets.UTF_8);
        }catch(Exception ex){throw new IllegalStateException("AI密钥无法解密，请恢复服务端主密钥或重新填写密钥");}
    }
    private byte[] masterKey(boolean create) throws Exception {
        synchronized(AssistantSecretCipher.class){
            if(!create&&!Files.exists(keyPath))throw new IllegalStateException("Missing master key");
            Files.createDirectories(keyPath.getParent());
            Path lockPath=keyPath.resolveSibling(keyPath.getFileName()+".lock");
            try(var channel=FileChannel.open(lockPath,StandardOpenOption.CREATE,StandardOpenOption.WRITE);var lock=channel.lock()){
                if(!Files.exists(keyPath)){
                    if(!create)throw new IllegalStateException("Missing master key");
                    byte[] generated=new byte[32];RANDOM.nextBytes(generated);
                    Path staged=keyPath.resolveSibling(keyPath.getFileName()+"."+UUID.randomUUID()+".tmp");
                    Files.write(staged,generated,StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE);
                    restrict(staged);
                    if(!Arrays.equals(Files.readAllBytes(staged),generated))throw new IllegalStateException("Key verification failed");
                    try{Files.move(staged,keyPath,StandardCopyOption.ATOMIC_MOVE);}catch(AtomicMoveNotSupportedException ex){Files.move(staged,keyPath);}
                }
                byte[] key=Files.readAllBytes(keyPath);if(key.length!=32)throw new IllegalStateException("Invalid key");
                restrict(keyPath);return key;
            }
        }
    }
    private static void restrict(Path path) throws Exception {
        var posix=Files.getFileAttributeView(path,PosixFileAttributeView.class);
        if(posix!=null){posix.setPermissions(PosixFilePermissions.fromString("rw-------"));return;}
        var acl=Files.getFileAttributeView(path,AclFileAttributeView.class);
        if(acl!=null)acl.setAcl(List.of(AclEntry.newBuilder().setType(AclEntryType.ALLOW).setPrincipal(Files.getOwner(path))
            .setPermissions(EnumSet.allOf(AclEntryPermission.class)).build()));
    }
}
