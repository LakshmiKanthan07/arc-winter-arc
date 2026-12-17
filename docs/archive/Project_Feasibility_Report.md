# Project Feasibility Report: ARC vs ScalpSense

Amazon Winter Hacks, four-day build, AWS stack.
Sources: `ARC_Winter_Arc_Fitness_Project.md`, `ScalpSense_Dandruff_Project.md`.

> Dataset names below come from memory, not a live check. Open each link, confirm the licence and download access, and do this before Day 1.

---

## TL;DR

| | **ARC (fitness drop-off)** | **ScalpSense (scalp health)** |
|---|---|---|
| Overall feasibility | **High** | **Medium-Low** |
| Real public data for the core AI | Yes (churn + longitudinal wellness logs) | Weak (scalp images are restricted or small) |
| AI that works without a dataset | Yes (rules on a personal baseline) | Partly (trend charts; the vision part fails) |
| Medical / legal risk | Low | High (looks like diagnosis) |
| Demo strength | Strong, clear story | Visually striking, but the core claim is fragile |
| Fit with the "Winter" theme | Direct ("Winter Arc") | Good (cold, dry season) |
| Build risk in 4 days | Low | Medium (S3 uploads, CV, weather API, consent/delete) |
| **Recommendation** | **Pick this** | Backup only |

**Pick ARC.** It has real labelled data to train a defensible baseline model, its AI still works with zero data (rules on the user's own baseline), it carries no medical liability, and the "Winter Arc" story fits the event exactly. ScalpSense rests on a vision model it probably can't train properly, and judges will push on the diagnosis question.

---

## 1. ARC: AI-Powered Fitness Consistency and Drop-Off Prevention

### 1.1 What it is
A habit-consistency app. Users log planned and completed workouts plus quick check-ins (energy, motivation, sleep). The app builds a personal baseline, spots decline early, gives a Low/Moderate/High drop-off risk with its reasons, and suggests one realistic intervention, then records whether it helped.

### 1.2 Datasets

| Dataset | What it gives you | Fit | Licence (verify) |
|---|---|---|---|
| **Kaggle "Gym customers churn" (Model Fitness)** | ~4,000 members, binary `Churn` label, features such as `Avg_class_frequency_total`, `Avg_class_frequency_current_month`, `Lifetime`, contract period, age | **Best for training a real churn classifier.** The current-month vs total frequency drop is exactly ARC's "attendance change" feature | Kaggle, check the page |
| **PMData (Simula, 2020)** | 16 people, ~5 months: Fitbit activity, sleep, **self-reported** fatigue, mood, readiness, stress, sore areas, training sessions | **Best longitudinal match** for motivation and sleep trends; good for building and testing feature extraction | CC BY 4.0 |
| **LifeSnaps (Zenodo, 2022)** | 71 people, ~4 months, Fitbit plus daily mood/stress surveys | Longitudinal; you can define "inactive N days" labels yourself | CC BY 4.0 |
| Kaggle "FitBit Fitness Tracker Data" (Fitabase) | 30 people, 31 days | Too short for drop-off; fine for UI sample data | CC0 |
| Kaggle "Gym Members Exercise Dataset" | Cross-sectional, partly synthetic | Not usable for prediction | n/a |

**Takeaway:** You can honestly report precision/recall/F1 on the gym-churn dataset with a held-out split and a Logistic Regression baseline against XGBoost. Use PMData or LifeSnaps to show that the time-window features compute correctly on real longitudinal logs. Be clear in the pitch that a member-level churn model is a proxy for ARC's per-user, per-week risk. It is not the same task.

### 1.3 Technical feasibility

| Component | Difficulty | Notes |
|---|---|---|
| Workout logging + goals (CRUD) | Easy | Lambda + DynamoDB, or a single table |
| Feature extraction (weekly attendance, gap, completion rate, motivation slope) | Easy | ~100 lines of Python/JS over a rolling window |
| Rule-based risk + explanation | Easy | Thresholds against the user's own baseline, with the reasons listed |
| Trained churn model | Easy-Medium | scikit-learn/XGBoost offline; ship the model file inside Lambda. No SageMaker needed |
| Intervention engine | Easy | Rule table (already in the spec) |
| Intervention wording | Optional | **Amazon Bedrock** (Claude) can phrase the suggestion kindly from the chosen rule and its signals. Cheap AWS "AI" points. Keep the rule as the decision-maker |
| Feedback loop | Easy | Accept/reject + did-next-workout flags |
| Auth (Cognito), EventBridge reminders, SNS | Medium | Only if time permits; the demo works without them |

### 1.4 AWS fit
Amplify, API Gateway, Lambda, DynamoDB is a standard serverless app. Add Bedrock for the intervention text and EventBridge for a weekly check-in. SageMaker is overkill; a pickled model inside Lambda (or a Lambda container) is enough.

### 1.5 Risks
- **Data-to-task mismatch.** Gym churn is monthly and member-level; ARC is weekly and personal. Mitigation: present the trained model as "validates which signals predict churn" and the rules as the live engine.
- **Crowded space.** Habit and fitness apps are common. The differentiators that must show in the demo are **personal baseline + early warning + explanation + adaptive intervention**.
- **Synthetic demo user.** Label it clearly, as the spec already says.

### 1.6 Scorecard (out of 5)

| Criterion | Score |
|---|---|
| Data availability | 4 |
| Build feasibility in 4 days | 5 |
| AI depth that holds up to questions | 4 |
| Novelty | 3 |
| Demo clarity | 5 |
| Ethics / legal risk (5 = safe) | 5 |
| Theme fit | 5 |
| **Total** | **31 / 35** |

### 1.7 Suggested 4-day cut
- **Day 1:** Frontend (React/Next on Amplify), log workout, set goal, DynamoDB.
- **Day 2:** Feature extraction + charts. Train the churn model in a notebook (record the metrics).
- **Day 3:** Risk rules + "why" panel + intervention table + Bedrock wording + feedback buttons.
- **Day 4:** Seed a labelled fictional 6-week user whose attendance declines, deploy, rehearse the demo.

---

## 2. ScalpSense: AI-Powered Seasonal Scalp Health Monitoring

### 2.1 What it is
A symptom diary for scalp dryness, flaking, itching and redness. It combines photos, questionnaires, and local temperature/humidity to show trends and routine-change effects. It is framed as wellness, not diagnosis.

### 2.2 Datasets

| Dataset | What it gives you | Fit | Problem |
|---|---|---|---|
| **AI-Hub Korea "Scalp image by type" (유형별 두피 이미지)** | ~100k microscope scalp images, labels for dryness, oiliness, erythema, dandruff, folliculitis, hair loss with 0–3 severity | Scalp-specific, feature-level labels (not diagnoses), which is ideal on paper | **Access is usually limited to Korean residents or registered applicants; licence restricts redistribution.** Images come from a **trichoscope**, not phone cameras, so a model won't transfer to user photos |
| Kaggle / Roboflow "dandruff" / "scalp disease" sets | A few hundred to a few thousand images | Small, often scraped | Unclear licences, mixed labels, likely duplicates; can't be defended in front of judges |
| DermNet, Fitzpatrick17k, SCIN (Google) | General dermatology images | Not scalp-focused | Labels are diagnoses; licences restrictive; wrong domain |
| **Open-Meteo API** | Temperature + humidity, free, no key | Works | No problem |

**Takeaway:** There is **no openly licensed, phone-camera scalp dataset** with feature-level labels. The spec itself says that without one, image analysis becomes an "experimental extension". That removes the most impressive part of the project. The trend modelling (Component B) has **no public dataset at all**: symptom ratings plus weather plus routine for real users don't exist publicly, so any model would be trained on synthetic data, which the spec forbids presenting as real.

### 2.3 Technical feasibility

| Component | Difficulty | Notes |
|---|---|---|
| Questionnaire + timeline | Easy | |
| Photo upload to S3 with pre-signed URLs | Easy-Medium | Plus consent + delete flows, which the spec makes mandatory |
| Weather API | Easy | Open-Meteo |
| Vision model | **Hard / blocked by data** | Zero-shot with a VLM (e.g. Bedrock Claude describing "visible flakes: likely/unlikely") is possible, but cannot be validated and sits close to diagnosis |
| Symptom-weather correlation | Easy to compute, **meaningless on a 4-day dataset** | Needs weeks of real entries per user |
| Before/after routine comparison | Easy | Honest and useful, but simple |

### 2.4 AWS fit
Amplify, API Gateway, Lambda, S3, DynamoDB work well. Rekognition does not detect skin features; Rekognition Custom Labels would need the dataset you don't have. Bedrock multimodal is the only realistic vision path.

### 2.5 Risks
- **Medical liability.** Judges will ask "isn't this diagnosing seborrheic dermatitis?" Every output needs disclaimers, which weakens the demo.
- **Privacy.** Storing head and scalp photos means consent, encryption, and deletion; more work for little demo gain.
- **Bias.** Hair density, skin tone, and lighting all hurt accuracy (the spec admits this).
- **The core insight needs time.** "Your flaking rose when humidity dropped" needs weeks of data; in 4 days it will all be synthetic.
- **Thin AI without vision.** Take away the CV and it becomes a diary with a weather widget.

### 2.6 Scorecard (out of 5)

| Criterion | Score |
|---|---|
| Data availability | 1–2 |
| Build feasibility in 4 days | 3 |
| AI depth that holds up to questions | 2 |
| Novelty | 4 |
| Demo clarity | 3 |
| Ethics / legal risk (5 = safe) | 2 |
| Theme fit | 4 |
| **Total** | **19–20 / 35** |

### 2.7 When ScalpSense would be the better choice
- A team member can get AI-Hub access **and** you accept trichoscope-only images; or
- The judges value health-tech novelty over rigour, and you're comfortable leading with a Bedrock VLM "visual observation" feature labelled experimental.

---

## 3. Head-to-head

| Factor | ARC | ScalpSense |
|---|---|---|
| Can you report real metrics? | Yes (churn dataset) | Probably not |
| Does the AI still work if training fails? | Yes (baseline rules) | Mostly no |
| User data sensitivity | Low (workout logs) | High (body photos, health) |
| Live demo with real input | Yes; log a workout on stage | Photo upload works, but output is a disclaimer |
| Judge question you'll struggle with | "How is this different from Strava/Fitbit?" (you have an answer: early warning + explanations) | "How do you know it's accurate / not diagnosing?" (no good answer) |
| AWS services used meaningfully | 6–8 | 5–6 |

## 4. Recommendation

**Build ARC.** Make the trained churn model plus the explainable personal-baseline rules the technical core, add Bedrock-written interventions for polish, and keep Cognito/SNS/challenges as stretch goals.

Possible stretch: borrow ScalpSense's "environmental context" idea by pulling Open-Meteo weather into ARC as a feature ("cold mornings are when you skip; try evening sessions"). It's cheap, on-theme for winter, and makes the interventions feel smarter.
