package com.interviewos.ai;
import java.util.Map;
/** FR-IMM-02: conversation decisions have no scoring dependency. */
public interface InterviewDialoguePort {
    Map<String,Object> respond(Map<String,Object> context);
}
