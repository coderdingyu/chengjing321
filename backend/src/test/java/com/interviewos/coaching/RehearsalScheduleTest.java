package com.interviewos.coaching;

import org.junit.jupiter.api.Test;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class RehearsalScheduleTest {
    @Test void FR_DEF_02_differentRubricsCannotAdvanceEvenWithMatchingDimensionNames() {
        var versioned=new HashMap<>(item());versioned.put("rubricVersion","interview-six-v1.0");
        var p=practice("one",base,4,0);
        var result=RehearsalService.progress(versioned,List.of(p),base.plusSeconds(60));
        assertEquals(0,result.get("stage"));assertEquals("UNASSESSED",result.get("lastOutcome"));
    }
    final Instant base=Instant.parse("2026-09-01T08:00:00Z");
    Map<String,Object> item() { return Map.of("id","item","addedAt",base.toString(),"focusKeys",List.of("ownership"),"status","ACTIVE"); }
    Map<String,Object> practice(String id,Instant at,int score,int hint) {
        return Map.of("id",id,"reviewItemId","item","createdAt",at.toString(),"status","COMPLETED","answers",List.of(Map.of("answeredAt",at.plusSeconds(60).toString(),"hintLevel",hint,"text","我核对日志并验证假设。","feedback",Map.of("source","MODEL","dimensions",List.of(Map.of("key","ownership","score",score,"quote","我核对日志"))))));
    }

    @Test void FR_REV_02_intervalsAdvanceOnlyAfterDueReviewsAndCoveredFocusCanSucceedAlone() {
        var one=practice("one",base,3,0);
        var two=practice("two",base.plusSeconds(86400+60),3,0);
        var three=practice("three",base.plusSeconds(4*86400+120),3,0);
        var first=RehearsalService.progress(item(),List.of(one),base);
        assertEquals(1,first.get("stage")); assertEquals(base.plusSeconds(86400+60).toString(),first.get("dueAt"));
        var second=RehearsalService.progress(item(),List.of(two,one),base.plusSeconds(86400+60));
        assertEquals(2,second.get("stage")); assertEquals(base.plusSeconds(4*86400+120).toString(),second.get("dueAt"));
        var third=RehearsalService.progress(item(),List.of(three,one,two),base.plusSeconds(4*86400+120));
        assertEquals(3,third.get("stage")); assertEquals(base.plusSeconds(11*86400+180).toString(),third.get("dueAt"));
        assertEquals(false, third.get("mastered"));
        var four=practice("four",base.plusSeconds(11*86400+180),4,0);
        var graduated=RehearsalService.progress(item(),List.of(four,three,one,two),base.plusSeconds(20*86400));
        assertEquals(4,graduated.get("stage")); assertEquals(true,graduated.get("mastered"));
        assertEquals("MASTERED",graduated.get("status")); assertEquals(false,graduated.get("due"));
    }

    @Test void FR_REV_02_earlyPracticeAndHintedPracticeCannotFakeSpacedProgress() {
        var one=practice("one",base,3,0);
        var early=practice("early",base.plusSeconds(120),4,0);
        var after=RehearsalService.progress(item(),List.of(one,early),base.plusSeconds(200));
        assertEquals(1,after.get("stage")); assertEquals(2,after.get("reviewCount"));
        assertEquals(base.plusSeconds(86400+60).toString(),after.get("dueAt"));
        var hinted=practice("hinted",base.plusSeconds(86400+61),4,1);
        var reset=RehearsalService.progress(item(),List.of(one,early,hinted),base.plusSeconds(86400+121));
        assertEquals(0,reset.get("stage")); assertEquals("ASSISTED",reset.get("lastOutcome"));
    }

    @Test void FR_REV_02_missingOrInventedEvidenceDoesNotCountAsSuccess() {
        var p=practice("one",base,3,0);
        var noCoverage=Map.<String,Object>of("id","item","addedAt",base.toString(),"focusKeys",List.of("reasoning"),"status","ACTIVE");
        var result=RehearsalService.progress(noCoverage,List.of(p),base);
        assertEquals(0,result.get("stage")); assertEquals("KEEP_PRACTICING",result.get("lastOutcome"));
        var invented=Map.<String,Object>of("id","bad","reviewItemId","item","createdAt",base.toString(),"status","COMPLETED","answers",List.of(Map.of("answeredAt",base.plusSeconds(60).toString(),"text","我尚未完成验证。","hintLevel",0,"feedback",Map.of("source","MODEL","dimensions",List.of(Map.of("key","ownership","score",4,"quote","我已验证并排除问题"))))));
        assertEquals(0,RehearsalService.progress(item(),List.of(invented),base).get("stage"));
    }
}
