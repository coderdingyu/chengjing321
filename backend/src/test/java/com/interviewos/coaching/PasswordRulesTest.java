package com.interviewos.coaching;
import com.interviewos.identity.PasswordRules;
import com.interviewos.common.ApiException;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class PasswordRulesTest {
 @Test void FR_ACC_01_nonAsciiPasswordCannotBeSilentlyTruncated(){assertDoesNotThrow(()->PasswordRules.validate("安全密码".repeat(4)));assertThrows(ApiException.class,()->PasswordRules.validate("安".repeat(25)));assertThrows(ApiException.class,()->PasswordRules.validate(null));assertThrows(ApiException.class,()->PasswordRules.validate("short"));}
}
