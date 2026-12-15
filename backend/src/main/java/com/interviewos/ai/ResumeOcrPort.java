package com.interviewos.ai;
/** FR-RESUME-02: optional local OCR through a port. */
public interface ResumeOcrPort { String extractPdf(byte[] pdf) throws Exception; }
