package com.interviewos.resume;

import com.interviewos.common.ApiException;
import com.interviewos.common.Ids;
import com.interviewos.identity.AuthUser;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Service
public class ResumeService {
    private final ResumeRepository repo;
    private final ResumeParser parser;

    public ResumeService(ResumeRepository repo, ResumeParser parser) {
        this.repo = repo;
        this.parser = parser;
    }

    public Resume upload(AuthUser user, MultipartFile file) {
        try {
            Resume resume = new Resume();
            resume.setId(Ids.newId());
            resume.setUserId(user.id());
            resume.setFilename(file.getOriginalFilename() == null ? "resume.txt" : file.getOriginalFilename());
            resume.setRawText(parser.extractText(file));
            resume.setProfileJson(parser.toProfileJson(resume.getRawText()));
            resume.setCreatedAt(Instant.now());
            return repo.save(resume);
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw ApiException.badRequest("无法解析简历：" + e.getMessage());
        }
    }

    public Resume getOwned(String id, String userId) {
        Resume resume = repo.findById(id).orElseThrow(() -> ApiException.notFound("简历不存在"));
        if (!resume.getUserId().equals(userId)) {
            throw ApiException.forbidden("无权访问该简历");
        }
        return resume;
    }

    public Resume updateProfile(String id, String userId, String profileJson) {
        Resume resume = getOwned(id, userId);
        // Never allow raw profileJson updates to forge confirmed=true; explicit /confirm is required.
        try {
            var mapper = new com.fasterxml.jackson.databind.ObjectMapper();
            var map = mapper.readValue(profileJson == null || profileJson.isBlank() ? "{}" : profileJson,
                    new com.fasterxml.jackson.core.type.TypeReference<java.util.LinkedHashMap<String, Object>>() {});
            map.put("confirmed", parser.confirmed(resume.getProfileJson()));
            resume.setProfileJson(mapper.writeValueAsString(map));
        } catch (Exception e) {
            throw ApiException.badRequest("简历结构格式无效");
        }
        return repo.save(resume);
    }

    public List<Resume> mine(String userId) {
        return repo.findByUserIdOrderByCreatedAtDesc(userId);
    }

    /** FR-RESUME-01: only explicitly confirmed text becomes interview context. */
    public Resume confirm(String id,String userId,String text){
        if(text==null||text.trim().length()<20||text.length()>20000)throw ApiException.badRequest("请确认20至20000字的简历文字");
        var resume=getOwned(id,userId);resume.setRawText(text.trim());resume.setProfileJson(parser.serialize(parser.structure(text.trim(),true)));return repo.save(resume);
    }
    public String confirmedText(String id,String userId){var r=getOwned(id,userId);if(!parser.confirmed(r.getProfileJson()))throw ApiException.badRequest("请先确认简历解析结果，再用于面试");return r.getRawText();}

    public Map<String, Object> view(Resume r) {
        return Map.of(
                "id", r.getId(),
                "filename", r.getFilename(),
                "rawText", r.getRawText(),
                "profileJson", r.getProfileJson() == null ? "{}" : r.getProfileJson(),
                "createdAt", r.getCreatedAt().toString()
        );
    }
}
