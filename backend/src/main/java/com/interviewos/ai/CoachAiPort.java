package com.interviewos.ai;

import java.util.List;
import java.util.Map;

public interface CoachAiPort {
    List<Map<String, Object>> plan(String resume, String target, String jd);
    String question(Map<String, Object> context, String fallback);
    Map<String, Object> review(Map<String, Object> context, String answer);
    String hint(Map<String, Object> context, int level);
    Map<String, Object> outline(Map<String, Object> story, String length);
}
