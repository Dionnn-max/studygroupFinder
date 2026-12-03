-- Upgrade an existing Study Group Finder database without deleting its data.
USE study_group_finder;

DROP PROCEDURE IF EXISTS add_column_if_missing;
DELIMITER $$
CREATE PROCEDURE add_column_if_missing(
    IN table_name_value VARCHAR(64),
    IN column_name_value VARCHAR(64),
    IN alter_statement TEXT
)
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = table_name_value
          AND COLUMN_NAME = column_name_value
    ) THEN
        SET @statement_text = alter_statement;
        PREPARE prepared_statement FROM @statement_text;
        EXECUTE prepared_statement;
        DEALLOCATE PREPARE prepared_statement;
    END IF;
END$$
DELIMITER ;

CALL add_column_if_missing(
    'study_groups', 'admission_type',
    'ALTER TABLE study_groups ADD COLUMN admission_type ENUM(''open'',''approval_required'',''invite_only'') NOT NULL DEFAULT ''open'''
);
CALL add_column_if_missing(
    'study_groups', 'major_preference',
    'ALTER TABLE study_groups ADD COLUMN major_preference VARCHAR(100) NOT NULL DEFAULT ''Any major welcome'''
);
CALL add_column_if_missing(
    'study_groups', 'gender_preference',
    'ALTER TABLE study_groups ADD COLUMN gender_preference VARCHAR(100) NOT NULL DEFAULT ''No gender preference'''
);
CALL add_column_if_missing(
    'study_groups', 'study_style',
    'ALTER TABLE study_groups ADD COLUMN study_style VARCHAR(100) NOT NULL DEFAULT ''Collaborative problem solving'''
);
CALL add_column_if_missing(
    'study_groups', 'status',
    'ALTER TABLE study_groups ADD COLUMN status ENUM(''active'',''closed'') NOT NULL DEFAULT ''active'''
);
CALL add_column_if_missing(
    'study_groups', 'closed_at',
    'ALTER TABLE study_groups ADD COLUMN closed_at DATETIME NULL'
);

DROP PROCEDURE add_column_if_missing;

CREATE TABLE IF NOT EXISTS join_requests (
    request_id INT NOT NULL AUTO_INCREMENT,
    group_id INT NOT NULL,
    student_id INT NOT NULL,
    status ENUM('pending', 'approved', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
    requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at DATETIME NULL,
    decided_by INT NULL,
    PRIMARY KEY (request_id),
    UNIQUE KEY uq_join_request_group_student (group_id, student_id),
    KEY fk_join_requests_student_idx (student_id),
    KEY fk_join_requests_decider_idx (decided_by),
    CONSTRAINT fk_join_requests_group
        FOREIGN KEY (group_id) REFERENCES study_groups (group_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_join_requests_student
        FOREIGN KEY (student_id) REFERENCES students (student_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_join_requests_decider
        FOREIGN KEY (decided_by) REFERENCES students (student_id)
        ON DELETE SET NULL
) ENGINE=InnoDB;

SELECT 'Database upgrade complete.' AS message;
