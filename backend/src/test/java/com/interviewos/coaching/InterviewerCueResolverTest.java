package com.interviewos.coaching;

import org.junit.jupiter.api.Test;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class InterviewerCueResolverTest {

    @Test
    void FR_DIGITAL_02_derivesResumeGlanceAndProbingCuesFromContext() {
        var resumeCue = InterviewerCueResolver.resolve(
                "我看到你简历里写到负责高并发订单系统，能展开讲讲你本人承担的关键动作吗？",
                "FOLLOW_UP",
                "rigorous",
                true,
                null
        );
        assertEquals("resume", resumeCue.get("gaze"));
        assertEquals("check_notes", resumeCue.get("gesture"));
        assertEquals("probing", resumeCue.get("stance"));

        var strictProbe = InterviewerCueResolver.resolve(
                "你为什么选择这个方案？它的失效边界和压测验证结果是什么？",
                "FOLLOW_UP",
                "strict",
                false,
                null
        );
        assertEquals("skeptical", strictProbe.get("stance"));
        assertEquals("lean_in", strictProbe.get("gesture"));
        assertEquals("camera", strictProbe.get("gaze"));
    }

    @Test
    void FR_DIGITAL_02_honorsValidModelCuesAndRejectsUnknownValues() {
        var honored = InterviewerCueResolver.resolve(
                "好的，明白了。",
                "NEXT",
                "gentle",
                false,
                Map.of("stance", "encouraging", "gesture", "open_palm", "gaze", "camera")
        );
        assertEquals("encouraging", honored.get("stance"));
        assertEquals("open_palm", honored.get("gesture"));

        var sanitized = InterviewerCueResolver.resolve(
                "没关系，你可以先想一下。",
                "THINK",
                "gentle",
                false,
                Map.of("stance", "INVALID_MOOD", "gesture", "DANCE", "gaze", "MOON")
        );
        assertEquals("encouraging", sanitized.get("stance"));
        assertEquals("thinking", sanitized.get("gaze"));
        assertEquals("nod", sanitized.get("gesture"));
    }
}
