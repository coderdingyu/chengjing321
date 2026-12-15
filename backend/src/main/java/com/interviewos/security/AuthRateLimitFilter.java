package com.interviewos.security;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;

/** NFR-ACC-01: bounded authentication request rate without logging credentials. */
@Component @Order(-110)
public class AuthRateLimitFilter extends OncePerRequestFilter {
 private final ConcurrentHashMap<String,Window> windows=new ConcurrentHashMap<>();
 private static class Window {long started=System.currentTimeMillis();int count;}
 @Override protected void doFilterInternal(HttpServletRequest request,HttpServletResponse response,FilterChain chain)throws ServletException,IOException{
  if("POST".equals(request.getMethod())&&request.getRequestURI().startsWith("/api/v1/auth/")){
   long now=System.currentTimeMillis();windows.entrySet().removeIf(e->now-e.getValue().started>60000);
   if(windows.size()>10000){response.setStatus(429);return;}
   Window window=windows.computeIfAbsent(request.getRemoteAddr(),k->new Window());boolean exceeded;
   synchronized(window){if(now-window.started>60000){window.started=now;window.count=0;}exceeded=++window.count>40;}
   if(exceeded){response.setStatus(429);response.setHeader("Retry-After","60");response.setContentType("application/json;charset=UTF-8");response.getWriter().write("{\"success\":false,\"message\":\"操作较频繁，请一分钟后重试\",\"data\":null}");return;}
  }chain.doFilter(request,response);
 }
}
