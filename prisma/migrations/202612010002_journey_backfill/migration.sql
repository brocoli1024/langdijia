-- Existing handoff records keep their adoption date and any completed reports.
INSERT INTO AdoptionJourney (id,applicationId,petId,shelterId,petName,handoffAt,species,ageMonths,neutered,vaccinated,microchipped)
SELECT 'journey-'||lower(hex(randomblob(16))),a.id,p.id,p.shelterId,p.name,f.handoffAt,p.species,p.ageMonths,p.neutered,p.vaccinated,p.microchipped
FROM AdoptionFollowup f JOIN AdoptionApplication a ON a.id=f.applicationId JOIN Pet p ON p.id=a.petId
WHERE f.sequence=1 AND a.userId IS NOT NULL AND a.status='APPROVED'
ON CONFLICT(applicationId) DO NOTHING;

-- Taipei calendar anniversaries clamp to the final day of a shorter month.
WITH offsets(seq,months) AS (VALUES(2,1),(3,3)),
dates AS (SELECT j.applicationId,j.handoffAt,seq,months,
CASE WHEN typeof(j.handoffAt) IN ('integer','real') THEN j.handoffAt
ELSE round((julianday(j.handoffAt)-2440587.5)*86400000) END AS epoch
FROM AdoptionJourney j CROSS JOIN offsets),
localdates AS (SELECT *,datetime(epoch/1000,'unixepoch','+8 hours') AS localday FROM dates),
periods AS (SELECT *,date(localday,'start of month','+'||months||' months') AS target FROM localdates),
deadlines AS (SELECT *,epoch+CAST(julianday(target)-julianday(date(localday))+
min(CAST(strftime('%d',localday) AS INTEGER),CAST(strftime('%d',target,'+1 month','-1 day') AS INTEGER))-1 AS INTEGER)*86400000 AS due FROM periods)
INSERT INTO AdoptionFollowup(id,applicationId,sequence,handoffAt,dueAt)
SELECT 'followup-'||lower(hex(randomblob(16))),applicationId,seq,handoffAt,due FROM deadlines WHERE true
ON CONFLICT(applicationId,sequence) DO UPDATE SET dueAt=excluded.dueAt WHERE AdoptionFollowup.submittedAt IS NULL;
