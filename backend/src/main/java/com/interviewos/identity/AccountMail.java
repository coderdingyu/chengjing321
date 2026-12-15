package com.interviewos.identity;

import com.interviewos.common.ApiException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

/** FR-ACC-02: real SMTP only; never claim an unsent email was delivered. */
@Component
public class AccountMail {
    private final JavaMailSender sender;
    private final String from;
    private final String origin;
    public AccountMail(ObjectProvider<JavaMailSender> sender, @Value("${interviewos.mail.from:}") String from,
                       @Value("${interviewos.public-url:http://127.0.0.1:5173}") String origin) {
        this.sender=sender.getIfAvailable(); this.from=from; this.origin=origin.replaceAll("/$", "");
    }
    public boolean configured() { return sender != null && !from.isBlank(); }
    public void requireConfigured() {
        if (!configured()) throw new ApiException("MAIL_NOT_CONFIGURED", "尚未配置邮件服务，请在账号设置中使用当前密码修改密码，或联系部署管理员。", HttpStatus.SERVICE_UNAVAILABLE);
    }
    public void send(String email, String purpose, String token) {
        requireConfigured();
        var message = new SimpleMailMessage(); message.setFrom(from); message.setTo(email);
        message.setSubject("澄镜 · " + (purpose.equals("RESET") ? "重设密码" : "验证邮箱"));
        // Fragment avoids leaking one-time tokens into access logs or Referer headers.
        message.setText("请在30分钟内打开下方链接：\n" + origin + "/account-action#purpose="+purpose+"&token="+token+"\n如果不是你发起的操作，请忽略此邮件。");
        try { sender.send(message); }
        catch (Exception e) { throw new ApiException("MAIL_UNAVAILABLE", "邮件发送失败，请稍后重试。", HttpStatus.SERVICE_UNAVAILABLE); }
    }
}
