-- Penyesuaian untuk bimbingan belajar Nura Education:
-- Program (dulu Category), Mata Pelajaran, Jenjang, dan fitur tryout (subtes, skor per pilihan, peringkat).

-- Jenjang
CREATE TYPE "GradeLevel" AS ENUM ('X', 'XI', 'XII', 'ALUMNI');

-- Tipe soal berbobot per pilihan (mis. TKP)
ALTER TYPE "QuestionType" ADD VALUE 'WEIGHTED';

-- Category -> Program (data dipertahankan)
ALTER TABLE "Category" RENAME TO "Program";
ALTER TABLE "Program" RENAME CONSTRAINT "Category_pkey" TO "Program_pkey";
ALTER INDEX "Category_name_key" RENAME TO "Program_name_key";
ALTER INDEX "Category_slug_key" RENAME TO "Program_slug_key";
ALTER TABLE "Program" ADD COLUMN "description" TEXT,
ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Course" RENAME COLUMN "categoryId" TO "programId";
ALTER TABLE "Course" RENAME CONSTRAINT "Course_categoryId_fkey" TO "Course_programId_fkey";
CREATE INDEX "Course_programId_idx" ON "Course"("programId");

-- Level kesulitan diganti jenjang kelas
ALTER TABLE "Course" DROP COLUMN "level",
ADD COLUMN "gradeLevel" "GradeLevel",
ADD COLUMN "subjectId" TEXT;
DROP TYPE "CourseLevel";

-- Mata pelajaran
CREATE TABLE "Subject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Subject_name_key" ON "Subject"("name");
CREATE UNIQUE INDEX "Subject_slug_key" ON "Subject"("slug");
ALTER TABLE "Course" ADD CONSTRAINT "Course_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Tryout: subtes, skor per pilihan, nilai minimum per subtes, peringkat
ALTER TABLE "Question" ADD COLUMN "section" TEXT;
ALTER TABLE "QuestionOption" ADD COLUMN "score" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Quiz" ADD COLUMN "sectionMinimums" JSONB,
ADD COLUMN "showRanking" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "QuizAttempt" ADD COLUMN "sectionScores" JSONB;

-- Data peserta
ALTER TABLE "User" ADD COLUMN "gradeLevel" "GradeLevel",
ADD COLUMN "school" TEXT;
