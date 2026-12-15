package com.interviewos.identity;
import com.interviewos.common.ApiException;
import java.nio.charset.StandardCharsets;
/** FR-ACC-01: reject inputs beyond BCrypt's byte limit instead of truncating credentials. */
public final class PasswordRules {
 private PasswordRules(){}
 public static void validate(String password){if(password==null||password.length()<8||password.length()>64)throw ApiException.badRequest("密码需为8至64位");if(password.getBytes(StandardCharsets.UTF_8).length>72)throw ApiException.badRequest("密码的编码长度超过上限，请减少字符数量后重试");}
}
