package com.interviewos.ai;
import java.util.Map;
/** FR-LIVE-04: classify a transcript without generating another interviewer response. */
public interface LiveTurnClassifierPort { String classify(Map<String,Object> context,String transcript); }
