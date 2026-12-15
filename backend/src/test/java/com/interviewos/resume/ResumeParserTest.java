package com.interviewos.resume;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.ResumeOcrPort;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class ResumeParserTest {
    ResumeParser parser=new ResumeParser(new ObjectMapper(),pdf->"");
    @Test void FR_RESUME_01_docxTablesAndChineseTextAreExtractedWithExactOffsets()throws Exception{
        byte[] bytes;try(var doc=new XWPFDocument();var out=new ByteArrayOutputStream()){doc.createParagraph().createRun().setText("项目经历");doc.createTable(1,1).getRow(0).getCell(0).setText("我负责 Redis 缓存设计和验证，使用 Java 实现服务。");doc.write(out);bytes=out.toByteArray();}
        String text=parser.extractText(new MockMultipartFile("file","简历.docx","application/octet-stream",bytes));assertTrue(text.contains("Redis"));var profile=parser.structure(text,true);assertEquals("CONFIRMED",profile.get("status"));for(var item:(List<Map<String,Object>>)profile.get("items"))assertEquals(item.get("sourceQuote"),text.substring((int)item.get("start"),(int)item.get("end")));assertTrue(parser.confirmed(parser.serialize(profile)));
    }
    @Test void FR_RESUME_01_unknownFilesAndInvalidUtf8DoNotBecomeInventedResumeText(){assertThrows(Exception.class,()->parser.extractText(new MockMultipartFile("file","简历.exe","application/octet-stream",new byte[]{1,2})));assertThrows(Exception.class,()->parser.extractText(new MockMultipartFile("file","简历.txt","text/plain",new byte[]{(byte)0xff})));}
    @Test void FR_RESUME_01_contactInformationIsExcludedFromQuestionFragments(){String text="项目经历\n我负责订单查询服务的缓存设计，并验证一致性。\n联系电话 13812345678\n邮箱 abc@example.test";var profile=parser.structure(text,false);assertEquals("NEEDS_CONFIRMATION",profile.get("status"));assertFalse(profile.get("items").toString().contains("13812345678"));assertFalse(profile.get("items").toString().contains("@"));}
}
