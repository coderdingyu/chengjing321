package com.interviewos.coaching;
import com.interviewos.ai.ModelContext;
import com.interviewos.ai.ModelGateway;
import com.interviewos.identity.AuthUser;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.config.annotation.*;
import org.springframework.web.servlet.HandlerInterceptor;
import jakarta.servlet.http.*;

/** NFR-AI-05: synchronous AI entry points share the persisted per-account budget; offline mode does not burn paid AI quota. */
@Configuration
public class CoachQuotaConfig implements WebMvcConfigurer {
 private final CoachJobs jobs;private final ModelGateway gateway;
 public CoachQuotaConfig(CoachJobs jobs,ModelGateway gateway){this.jobs=jobs;this.gateway=gateway;}
 @Override public void addInterceptors(InterceptorRegistry registry){registry.addInterceptor(new HandlerInterceptor(){
  public boolean preHandle(HttpServletRequest req,HttpServletResponse res,Object handler){
   if("POST".equals(req.getMethod())){
    var auth=SecurityContextHolder.getContext().getAuthentication();
    if(auth!=null&&auth.getPrincipal() instanceof AuthUser u){
     if(req.getRequestURI().endsWith("/ai/check")||ModelContext.as(u.id(),gateway::configured))jobs.reserve(u);
    }
   }
   return true;
  }
 }).addPathPatterns("/api/v1/coach/plans","/api/v1/coach/practices","/api/v1/coach/practices/*/answers","/api/v1/coach/practices/*/hints","/api/v1/coach/stories/*/outlines","/api/v1/coach/ai/check");}
}
