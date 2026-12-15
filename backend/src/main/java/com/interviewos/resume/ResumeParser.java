package com.interviewos.resume;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.ai.ResumeOcrPort;
import com.interviewos.common.ApiException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.usermodel.*;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import java.nio.charset.*;
import java.util.*;
import java.util.regex.*;

/** FR-RESUME-01/02: editable source-linked structure, Unicode and DOCX tables. */
@Component
public class ResumeParser {
    private final ObjectMapper mapper;private final ResumeOcrPort ocr;
    public ResumeParser(ObjectMapper mapper,ResumeOcrPort ocr){this.mapper=mapper;this.ocr=ocr;}
    public String extractText(MultipartFile file)throws Exception{
        if(file.isEmpty()||file.getSize()>10_000_000)throw ApiException.badRequest("简历文件需为1字节至10MB");
        String name=Objects.toString(file.getOriginalFilename(),"").toLowerCase(Locale.ROOT);byte[] bytes=file.getBytes();String text;
        if(name.endsWith(".pdf")){
            try(var doc=Loader.loadPDF(bytes)){
                if(doc.getNumberOfPages()>8)throw ApiException.badRequest("简历最多8页，请只保留相关材料");
                text=new PDFTextStripper().getText(doc);
            }
            if(text.trim().length()<20){try{text=ocr.extractPdf(bytes);}catch(Exception ignored){text="";}}
        }else if(name.endsWith(".docx")){
            try(var doc=new XWPFDocument(file.getInputStream())){var buffer=new StringBuilder();body(doc.getBodyElements(),buffer);text=buffer.toString();}
        }else if(name.endsWith(".txt")){
            var charset=bytes.length>=2&&bytes[0]==(byte)0xff&&bytes[1]==(byte)0xfe?StandardCharsets.UTF_16LE:bytes.length>=2&&bytes[0]==(byte)0xfe&&bytes[1]==(byte)0xff?StandardCharsets.UTF_16BE:StandardCharsets.UTF_8;
            text=charset.newDecoder().onMalformedInput(CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(bytes)).toString();
        }else throw ApiException.badRequest("仅支持 PDF、DOCX 和 UTF-8/UTF-16 TXT 简历");
        text=text.replace("\uFEFF","").replace("\u0000","").trim();if(text.length()>20000)throw ApiException.badRequest("简历文字最多20000字，请精简后上传");return text;
    }
    private void body(List<IBodyElement>elements,StringBuilder buffer){for(var e:elements){if(e instanceof XWPFParagraph p)buffer.append(p.getText()).append('\n');else if(e instanceof XWPFTable t)for(var row:t.getRows())for(var cell:row.getTableCells())body(cell.getBodyElements(),buffer);}}
    public Map<String,Object> structure(String text,boolean confirmed){
        var items=new ArrayList<Map<String,Object>>();String type="experience";var matcher=Pattern.compile("[^\\r\\n]+").matcher(text);var skills=new LinkedHashSet<String>();
        while(matcher.find()){
            String line=matcher.group().trim();if(line.isBlank())continue;
            if(line.matches(".*(?:项目经历|项目经验|项目背景|项目介绍).*"))type="project";
            else if(line.matches(".*(?:工作经历|实习经历|任职经历|实践经历).*"))type="experience";
            else if(line.matches(".*(?:教育背景|教育经历|学历).*"))type="education";
            else if(line.matches(".*(?:专业技能|技术栈|技能清单).*"))type="skill";
            else if(line.matches(".*(?:个人信息|联系方式|基本信息).*"))type="contact";
            boolean contact=line.matches(".*(?:@|1[3-9]\\d{9}|身份证|联系电话|出生日期|居住地址).*");
            if(contact)continue;
            int offset=matcher.start()+matcher.group().indexOf(line);
            items.add(Map.of("id","fragment-"+items.size(),"type",type,"text",line,"sourceQuote",line,"start",offset,"end",offset+line.length()));
            skills.addAll(ResumeJdMatcher.extractSkills(line));
        }
        var profile=new LinkedHashMap<String,Object>();profile.put("version","resume-structured-v1");profile.put("confirmed",confirmed);profile.put("status",text.length()<20?"NEEDS_TEXT":confirmed?"CONFIRMED":"NEEDS_CONFIRMATION");profile.put("items",items);profile.put("skills",skills);
        profile.put("projects",items.stream().filter(x->"project".equals(x.get("type"))).map(x->x.get("text")).toList());profile.put("experience",items.stream().filter(x->"experience".equals(x.get("type"))).map(x->x.get("text")).toList());profile.put("education",items.stream().filter(x->"education".equals(x.get("type"))).map(x->x.get("text")).toList());return profile;
    }
    public String toProfileJson(String text){return serialize(structure(text,false));}
    public String serialize(Object profile){try{return mapper.writeValueAsString(profile);}catch(Exception e){throw ApiException.badRequest("简历结构化失败，请修改后重试");}}
    public boolean confirmed(String profile){try{return mapper.readTree(profile).path("confirmed").asBoolean();}catch(Exception e){return false;}}
}
