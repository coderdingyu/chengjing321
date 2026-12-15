package db.migration;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewos.coaching.TrainingSummary;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import java.util.*;

/** FR-DEF-03: bounded, portable H2/MySQL backfill; payload, versions and timestamps remain untouched. */
public class V7__backfill_training_summaries extends BaseJavaMigration {
    @Override public void migrate(Context context) throws Exception {
        var mapper = new ObjectMapper(); String cursor = "";
        var connection = context.getConnection();
        while (true) {
            var batch = new ArrayList<Map.Entry<String,TrainingSummary>>();
            try (var query = connection.prepareStatement("SELECT id,kind,payload FROM coach_documents WHERE id>? AND kind IN ('PRACTICE','SIMULATION','IMMERSIVE') ORDER BY id LIMIT 100")) {
                query.setString(1,cursor);
                try (var rows = query.executeQuery()) {
                    while (rows.next()) {
                        Map<String,Object> data = mapper.readValue(rows.getString("payload"), new TypeReference<>() {});
                        batch.add(Map.entry(rows.getString("id"),TrainingSummary.from(rows.getString("kind"),data)));
                    }
                }
            }
            if (batch.isEmpty()) break;
            try (var update = connection.prepareStatement("UPDATE coach_documents SET activity_title=?,activity_role=?,activity_status=?,activity_rubric=?,answer_count=?,assessed_count=?,pending_grade_count=?,failed_grade_count=? WHERE id=?")) {
                for (var row : batch) {
                    var s = row.getValue();
                    update.setString(1,s.title()); update.setString(2,s.role()); update.setString(3,s.status()); update.setString(4,s.rubric());
                    update.setInt(5,s.answers()); update.setInt(6,s.assessed()); update.setInt(7,s.pending()); update.setInt(8,s.failed());
                    update.setString(9,row.getKey()); update.addBatch(); cursor = row.getKey();
                }
                update.executeBatch();
            }
        }
    }
}
