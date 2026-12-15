package com.interviewos.media;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class InterviewerTurnPolicyTest {
    @Test void FR_DIGITAL_01_noOptInAndBriefSpeechCannotTriggerInterjection(){var p=new InterviewerTurnPolicy();p.speechStarted(100);assertFalse(p.permit(20000));p.enable(true);assertFalse(p.permit(1000));assertTrue(p.permit(16000));assertTrue(p.talking());assertFalse(p.permit(16001));}
    @Test void FR_DIGITAL_01_holdCooldownAndTwoInterjectionBudgetAreEnforced(){var p=new InterviewerTurnPolicy();p.enable(true);p.speechStarted(0);assertTrue(p.permit(16000));p.speechStarted(17000);assertFalse(p.permit(34000));p.defer(30000);assertFalse(p.permit(89000));assertTrue(p.permit(91000));p.speechStarted(100000);assertFalse(p.permit(180000));p.speechStopped();assertTrue(p.permit(180000));}
}
