package com.interviewos.consent;

import com.interviewos.common.ApiException;
import com.interviewos.common.Ids;
import com.interviewos.identity.AuthUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.Set;

/** FR-CN-01 / FR-CN-02 / FR-CN-03 */
@Service
public class ConsentService {
    private static final Set<String> MODES = Set.of("PRACTICE", "ASSESSMENT", "ONEWAY", "VOICE");
    private final ConsentRepository repo;
    private final String version;

    public ConsentService(ConsentRepository repo, @Value("${interviewos.consent-version}") String version) {
        this.repo = repo;
        this.version = version;
    }

    @Transactional
    public ConsentRecord submit(AuthUser user, String mode, boolean mic, boolean camera, boolean transcript, boolean metrics, boolean recording) {
        if (!MODES.contains(mode)) {
            throw ApiException.badRequest("未知同意模式");
        }
        if (!mic) {
            throw ApiException.badRequest("麦克风同意为进入房间的最低要求");
        }
        repo.findFirstByUserIdAndModeAndRevokedAtIsNullOrderByCreatedAtDesc(user.id(), mode)
                .ifPresent(prev -> prev.setRevokedAt(Instant.now()));
        ConsentRecord rec = new ConsentRecord();
        rec.setId(Ids.newId());
        rec.setUserId(user.id());
        rec.setMode(mode);
        rec.setVersion(version);
        rec.setMicOk(true);
        rec.setCameraOk(camera);
        rec.setTranscriptOk(transcript);
        rec.setMetricsOk(metrics);
        rec.setRecordingOk(recording);
        rec.setCreatedAt(Instant.now());
        return repo.save(rec);
    }

    public ConsentRecord requireActive(String userId, String mode) {
        return repo.findFirstByUserIdAndModeAndRevokedAtIsNullOrderByCreatedAtDesc(userId, mode)
                .orElseThrow(() -> ApiException.forbidden("请先签署" + mode + "模式知情同意书"));
    }

    public ConsentRecord current(String userId, String mode) {
        return repo.findFirstByUserIdAndModeAndRevokedAtIsNullOrderByCreatedAtDesc(userId, mode).orElse(null);
    }

    @Transactional
    public void revoke(String userId, String mode) {
        repo.findFirstByUserIdAndModeAndRevokedAtIsNullOrderByCreatedAtDesc(userId, mode)
                .ifPresent(prev -> prev.setRevokedAt(Instant.now()));
    }

    public Map<String, Object> toView(ConsentRecord rec) {
        if (rec == null) {
            return Map.of("signed", false, "version", version);
        }
        return Map.of(
                "signed", true,
                "id", rec.getId(),
                "mode", rec.getMode(),
                "version", rec.getVersion(),
                "micOk", rec.isMicOk(),
                "cameraOk", rec.isCameraOk(),
                "transcriptOk", rec.isTranscriptOk(),
                "metricsOk", rec.isMetricsOk(),
                "recordingOk", rec.isRecordingOk()
        );
    }
}
