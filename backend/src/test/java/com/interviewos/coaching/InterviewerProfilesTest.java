package com.interviewos.coaching;

import com.interviewos.ai.LiveProtocol;
import com.interviewos.common.ApiException;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class InterviewerProfilesTest {
    @Test void FR_PERSONA_01_allAppearancesCanUseEveryStyleAndRole(){
        for(var avatar:InterviewerProfiles.AVATARS)for(var style:InterviewerProfiles.STYLES)for(var role:InterviewBlueprint.PERSONAS){
            var result=InterviewerProfiles.validate(1,Map.of("round",1,"avatarId",avatar.get("id"),"style",style.get("id"),"roleId",role.get("id")));
            assertEquals(style.get("id"),result.get("style"));assertEquals(avatar.get("id"),result.get("avatarId"));assertEquals(role.get("id"),result.get("roleId"));
        }
    }
    @Test void FR_PERSONA_01_selectedRoundsMustBeCompleteWithoutDuplicates(){
        assertEquals(3,InterviewerProfiles.normalize("ALL",List.of(InterviewerProfiles.defaults(3),InterviewerProfiles.defaults(1),InterviewerProfiles.defaults(2))).size());
        assertThrows(ApiException.class,()->InterviewerProfiles.normalize("ALL",List.of(InterviewerProfiles.defaults(1),InterviewerProfiles.defaults(1),InterviewerProfiles.defaults(3))));
        assertThrows(ApiException.class,()->InterviewerProfiles.normalize("SECOND",List.of(InterviewerProfiles.defaults(1))));
        assertEquals(2,InterviewerProfiles.normalize("SECOND",List.of(InterviewerProfiles.defaults(2))).get(0).get("round"));
    }
    @Test void FR_PERSONA_02_voiceIsValidatedAgainstProviderAndPersistedRound(){
        var config=InterviewerProfiles.defaults(2);var profile=new HashMap<>(config);profile.put("voices",Map.of("stepfun","wenrounansheng","openai","coral"));
        assertEquals("wenrounansheng",InterviewerProfiles.voice(Map.of("interviewerProfile",profile,"hasRoundConfigs",true),"stepfun",""));
        assertThrows(ApiException.class,()->InterviewerProfiles.voice(Map.of("interviewerProfile",profile,"hasRoundConfigs",true),"stepfun","linjiajiejie"));
        var invalid=new HashMap<>(config);invalid.put("voices",Map.of("stepfun","coral"));assertThrows(ApiException.class,()->InterviewerProfiles.validate(2,invalid));
        assertEquals(10,LiveProtocol.OPENAI.voices().size());
        assertEquals(3,LiveProtocol.STEP.voices().size());
        assertEquals("zhixingjiejie",InterviewerProfiles.defaultVoices("lu").get("stepfun"));
    }
    @Test void FR_PERSONA_03_legacyStylesMapWithoutChangingScoringAndRoles(){
        assertEquals("rigorous",InterviewerProfiles.style("natural"));assertEquals("gentle",InterviewerProfiles.style("gentle"));assertEquals("strict",InterviewerProfiles.style("pressure"));
        for(String style:List.of("gentle","strict","rigorous")){
            String instructions=InterviewBlueprint.instructions(Map.of("style",style,"interviewer",InterviewBlueprint.persona("peer")));
            assertTrue(instructions.contains("岗位"));assertTrue(instructions.contains("不参与评分"));assertFalse(instructions.contains("友好自然"));
        }
    }
}
