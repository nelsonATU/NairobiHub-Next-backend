CREATE TABLE "Service" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ModelProfileService" (
  "modelProfileId" TEXT NOT NULL,
  "serviceId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModelProfileService_pkey" PRIMARY KEY ("modelProfileId", "serviceId")
);

CREATE UNIQUE INDEX "Service_name_key" ON "Service"("name");
CREATE UNIQUE INDEX "Service_slug_key" ON "Service"("slug");
CREATE INDEX "Service_isActive_sortOrder_idx" ON "Service"("isActive", "sortOrder");
CREATE INDEX "ModelProfileService_serviceId_idx" ON "ModelProfileService"("serviceId");

ALTER TABLE "ModelProfileService" ADD CONSTRAINT "ModelProfileService_modelProfileId_fkey"
FOREIGN KEY ("modelProfileId") REFERENCES "ModelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ModelProfileService" ADD CONSTRAINT "ModelProfileService_serviceId_fkey"
FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Service" ("id", "name", "slug", "description", "sortOrder", "updatedAt") VALUES
('service-companionship','Companionship','companionship','Social companionship for adults.',1,CURRENT_TIMESTAMP),
('service-dinner-dates','Dinner dates','dinner-dates','Dining and social outings.',2,CURRENT_TIMESTAMP),
('service-events','Event attendance','event-attendance','Attendance at public and private social events.',3,CURRENT_TIMESTAMP),
('service-travel','Travel companion','travel-companion','Companionship during travel and excursions.',4,CURRENT_TIMESTAMP),
('service-social','Social outings','social-outings','Social activities and outings.',5,CURRENT_TIMESTAMP),
('service-photo','Photo sessions','photo-sessions','Arranged photography sessions.',6,CURRENT_TIMESTAMP),
('service-video','Video calls','video-calls','Online video conversations.',7,CURRENT_TIMESTAMP),
('service-hosting','Event hosting','event-hosting','Hosting and appearance at events.',8,CURRENT_TIMESTAMP),
('service-other','Other','other','Other services described in the profile.',9,CURRENT_TIMESTAMP);
