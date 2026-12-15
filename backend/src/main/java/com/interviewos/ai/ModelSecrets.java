package com.interviewos.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;

/** NFR-MODEL-01: AES-GCM, random nonce, ciphertext bound to owner/profile/endpoint. */
@Component
public class ModelSecrets {
    private final SecretKeySpec key;
    public ModelSecrets(@Value("${interviewos.model-vault-key:${interviewos.jwt.secret}}") String master) {
        try{key=new SecretKeySpec(MessageDigest.getInstance("SHA-256").digest(("interviewos/model-vault/v1:"+master).getBytes(StandardCharsets.UTF_8)),"AES");}
        catch(Exception e){throw new IllegalStateException("无法初始化模型密钥库");}
    }
    public String seal(String plain,String binding){try{
        byte[] nonce=new byte[12];new SecureRandom().nextBytes(nonce);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE,key,new GCMParameterSpec(128,nonce));c.updateAAD(binding.getBytes(StandardCharsets.UTF_8));
        return Base64.getEncoder().encodeToString(nonce)+"."+Base64.getEncoder().encodeToString(c.doFinal(plain.getBytes(StandardCharsets.UTF_8)));
    }catch(Exception e){throw new IllegalStateException("无法保存模型密钥");}}
    public String open(String text,String binding){try{String[] parts=text.split("\\.");Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,Base64.getDecoder().decode(parts[0])));c.updateAAD(binding.getBytes(StandardCharsets.UTF_8));return new String(c.doFinal(Base64.getDecoder().decode(parts[1])),StandardCharsets.UTF_8);}
    catch(Exception e){throw com.interviewos.common.ApiException.badRequest("密钥库无法解密，请重新填写此配置的 API Key");}}
}
