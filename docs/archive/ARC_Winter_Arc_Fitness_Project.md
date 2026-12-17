# ARC: AI-Powered Fitness Consistency and Drop-Off Prevention

## 1. Project Overview

**ARC** is an AI-assisted fitness consistency platform designed to help
people maintain a workout routine after the initial burst of motivation
fades.

The idea comes from a familiar pattern: people start a "Winter Arc" with
ambitious gym goals, but after a few weeks, missed sessions, academic or
work pressure, fatigue, and loss of interest can make consistency
difficult.

ARC is not another workout logger. Its central goal is to identify
changes in a user's exercise behaviour, estimate the risk of becoming
inactive, and suggest realistic interventions before the routine breaks
down.

**Tagline:** Don't just start your Winter Arc. Finish it.

## 2. Problem Statement

Many people begin a fitness journey with high motivation. They set
ambitious goals, join a gym, plan workouts, and expect rapid progress.

Over time: - Initial excitement fades. - A missed workout becomes
several missed workouts. - College, work, and personal schedules
interfere. - The workout plan may be too demanding. - Progress may feel
slow or invisible. - Users may lose interest when they do not see
immediate results.

Many fitness applications record activity, workouts, calories, and
progress. However, recording a missed workout is not the same as helping
someone understand why consistency is declining.

### The gap

ARC focuses on the period before a user becomes inactive: - Detect
changes in workout attendance and completion. - Consider self-reported
motivation and schedule constraints. - Estimate the risk of future
inactivity. - Recommend a manageable next step. - Learn which
interventions are useful to each user.

The goal is to support sustainable habits, not shame users for missing
sessions.

## 3. Proposed Solution

### 3.1 Consistency tracking

Users record a small amount of information after a planned workout or at
the end of the day: - Whether they attended the gym. - Whether they
completed the planned workout. - Workout duration. - Energy level. -
Motivation level. - Sleep duration. - Optional reason for missing a
session.

Keep logging quick. Excessive manual data entry can itself reduce
engagement.

### 3.2 Behavioural pattern detection

ARC analyses changes in the user's routine: - Declining weekly
attendance. - Increasing gaps between workouts. - Lower workout
completion rates. - Repeatedly postponing planned sessions. - Declining
self-reported motivation.

Example insight:

> Your gym attendance has decreased over the last two weeks, and you
> have missed several planned sessions. Consider adjusting your weekly
> target.

The system should explain which observed behaviours contributed to an
insight.

### 3.3 Drop-off risk estimation

ARC estimates whether the user's current behaviour resembles patterns
associated with becoming inactive.

Potential output categories: - **Low risk:** routine appears relatively
stable. - **Moderate risk:** consistency has started to decline. -
**High risk:** several indicators suggest a sustained interruption may
be developing.

These are behavioural estimates, not certainties. Do not present a risk
score as a judgement about the user's character or commitment.

### 3.4 Personalised intervention engine

Instead of sending the same reminder to everyone, ARC suggests an action
based on the user's observed pattern.

  -----------------------------------------------------------------------
  Observed pattern                    Possible intervention
  ----------------------------------- -----------------------------------
  Repeatedly missing morning workouts Suggest choosing a more realistic
                                      workout time

  Motivation declining                Set a smaller, achievable weekly
                                      target

  Busy academic or work schedule      Suggest a shorter workout or
                                      alternative session

  Repeatedly abandoning complex plans Simplify the routine

  Losing interest in the same routine Offer a safe, varied challenge

  Returning after a break             Suggest a gradual restart
  -----------------------------------------------------------------------

The system should not encourage excessive exercise, guilt, or
punishment. Rest and recovery are part of a sustainable fitness routine.

### 3.5 ARC challenges and accountability

Users can participate in achievable challenges: - Complete three planned
sessions this week. - Maintain a realistic routine for two consecutive
weeks. - Record progress consistently. - Join a small friends'
accountability group. - Celebrate personal milestones.

Streaks should account for planned rest days and should not punish users
for taking recovery time.

### 3.6 Progress beyond appearance

Track more than body weight or appearance: - Workout consistency. -
Strength progression. - Workout completion. - Energy and recovery
check-ins. - Sleep habits. - Personal milestones.

This makes the experience more sustainable and avoids making appearance
the only measure of success.

## 4. AI and Machine-Learning Components

The main technical contribution is the combination of behavioural
pattern detection, inactivity-risk estimation, and personalised
intervention selection.

### Component A: Behavioural feature extraction

**Purpose:** Convert workout logs and check-ins into useful time-based
features.

  -----------------------------------------------------------------------
  Feature                             Meaning
  ----------------------------------- -----------------------------------
  Weekly attendance                   Number of completed gym sessions
                                      per week

  Attendance change                   Difference from the user's recent
                                      baseline

  Consecutive missed sessions         Length of the current interruption

  Workout completion rate             Completed sessions divided by
                                      planned sessions

  Motivation trend                    Change in self-reported motivation

  Sleep trend                         Recent self-reported sleep duration

  Schedule pressure                   User-reported workload or time
                                      constraints

  Time since last workout             Gap since the last completed
                                      session
  -----------------------------------------------------------------------

Use a rolling time window so the system can compare recent behaviour
with the user's own baseline.

### Component B: Drop-off risk estimation

**Purpose:** Estimate the likelihood that a user will become inactive
over a defined future period.

Potential models: - Logistic Regression as an interpretable baseline. -
Random Forest. - XGBoost.

A practical target definition must be chosen before training. For
example, the team could define inactivity as no logged workout for a
specified number of days, provided that the definition is documented and
tested.

The model needs suitable historical data. A small synthetic
demonstration dataset can help test the pipeline, but it cannot
establish real-world predictive performance.

If there is no suitable labelled dataset, implement transparent
behavioural rules and present ML as a prototype or future extension. Do
not invent model accuracy.

### Component C: Personalised intervention selection

**Purpose:** Select a useful, achievable intervention based on the
user's current pattern.

For the hackathon MVP, begin with an explainable rule-based engine: 1.
Detect the main consistency issue. 2. Check the user's stated schedule
and preferences. 3. Select one manageable intervention. 4. Ask the user
whether it was useful. 5. Record whether the user followed it and what
happened next.

A future version could learn which interventions work better for
different behavioural patterns. A full reinforcement-learning system is
not necessary for a four-day hackathon.

## 5. Differentiation

Workout logging, reminders, social challenges, and habit streaks already
exist in fitness products. Those features alone are not a strong
differentiator.

ARC should focus on: 1. **Personal behavioural baseline:** learn what a
normal routine looks like for each user. 2. **Early drop-off signals:**
identify meaningful changes before a prolonged inactivity period. 3.
**Explainable risk estimation:** show which behavioural signals
contributed to the estimate. 4. **Adaptive interventions:** suggest a
realistic action rather than sending generic reminders. 5. **Feedback
loop:** record whether the intervention helped and use that feedback to
improve future suggestions.

The strongest hackathon demonstration is a clear example of detecting a
developing consistency problem and responding appropriately.

## 6. Proposed AWS Architecture

  -----------------------------------------------------------------------
  AWS service                         Responsibility
  ----------------------------------- -----------------------------------
  AWS Amplify                         Host and deploy the frontend

  Amazon Cognito                      User authentication

  Amazon API Gateway                  Expose backend API endpoints

  AWS Lambda                          Handle workout logs, feature
                                      extraction, and intervention logic

  Amazon DynamoDB                     Store profiles, goals, workout
                                      logs, and check-ins

  Amazon EventBridge                  Schedule check-ins and reminders

  Amazon SNS                          Send optional notifications

  Amazon S3                           Store optional profile images or
                                      user-uploaded content

  Amazon SageMaker                    Optional model training and
                                      inference, if time permits
  -----------------------------------------------------------------------

### High-level data flow

1.  User creates a profile and sets a realistic fitness goal.
2.  User records planned and completed workouts.
3.  Backend stores activity and check-in records in DynamoDB.
4.  Lambda extracts behavioural features.
5.  A risk model or transparent rules estimate current drop-off risk.
6.  Intervention engine selects a suitable suggestion.
7.  Dashboard explains the insight and displays progress.
8.  User provides feedback on the intervention.

For a four-day hackathon, keep the architecture simple. A lightweight
model or rules-based inference function is likely more practical than
deploying a complex ML service.

## 7. Four-Day Hackathon Plan

### Day 1 --- Core application

-   Build the frontend dashboard.
-   Implement user onboarding and goal setting.
-   Create workout logging.
-   Configure authentication if time permits.
-   Set up API Gateway, Lambda, and DynamoDB.

**Deliverable:** Users can create a profile, set a goal, and record
workouts.

### Day 2 --- Behavioural analytics

-   Calculate weekly attendance.
-   Calculate workout completion rate.
-   Track missed-session gaps.
-   Add motivation and energy check-ins.
-   Build consistency and progress charts.

**Deliverable:** A dashboard that shows changes in the user's routine.

### Day 3 --- Risk estimation and interventions

-   Implement a baseline risk model or explainable rules.
-   Define and document the inactivity target.
-   Add intervention selection.
-   Add user feedback on suggested interventions.
-   Display why an intervention was selected.

**Deliverable:** ARC can identify a declining routine and suggest a
realistic next action.

### Day 4 --- Challenges, deployment, and demo

-   Add a simple weekly challenge.
-   Add optional reminders.
-   Test the end-to-end workflow.
-   Deploy the application.
-   Prepare a demo using clearly labelled sample data.
-   Explain the model's limitations and AWS architecture.

**Deliverable:** A deployed, end-to-end hackathon prototype.

## 8. Data Strategy and Feasibility

The quality of the drop-off model depends on meaningful historical
behaviour data.

Before claiming predictive performance, define: - What counts as a
workout. - What counts as inactivity. - How long the prediction horizon
is. - Which features are available before the prediction point. - How
training and test users or time periods are separated.

### Possible data sources

-   User-generated workout logs collected during testing.
-   Public activity datasets, if their schema and licence are suitable.
-   Clearly labelled synthetic data for interface and pipeline testing.

Synthetic data can demonstrate that the application works, but it cannot
validate real-world prediction accuracy.

### Practical fallback

If there is not enough labelled data for a defensible ML model: 1. Build
personal-baseline calculations. 2. Use transparent rules to flag
declining consistency. 3. Explain the signals behind each flag. 4.
Collect feedback during the demo. 5. Present supervised prediction as a
future improvement requiring more real-world data.

This is more credible than reporting an unsupported accuracy score.

## 9. Evaluation Plan

### Application evaluation

-   Can users create goals and log workouts?
-   Are weekly attendance and completion metrics calculated correctly?
-   Does the dashboard show missed sessions accurately?
-   Are reminders and check-ins functioning?

### Model evaluation

If labelled data is available, report: - Precision - Recall - F1-score -
Confusion matrix - Calibration, if appropriate

For an inactivity-risk system, false negatives and false positives both
matter. A false positive may unnecessarily worry a user; a false
negative may fail to identify a routine that needs attention.

Use a time-aware or user-separated evaluation design to avoid leakage.
Compare the model with a simple baseline.

### Intervention evaluation

Measure: - Whether users view the intervention. - Whether they accept
it. - Whether they complete the suggested action. - Whether their
subsequent routine changes.

A short hackathon test can assess usability, but it cannot establish
long-term retention impact.

## 10. Responsible Design

ARC should support healthy, sustainable activity.

The application must: - Avoid shaming users for missed workouts. - Treat
rest and recovery as legitimate parts of training. - Avoid encouraging
excessive exercise. - Avoid making medical or injury diagnoses. - Avoid
treating body weight or appearance as the only measure of progress. -
Protect personal fitness and behavioural data. - Explain that risk
estimates are uncertain. - Let users control notifications and data
sharing.

If a user reports pain, injury, or concerning symptoms, ARC should not
encourage them to train through it. It should advise them to seek
appropriate professional guidance.

## 11. Suggested Hackathon Demo

Use one clearly labelled fictional user journey:

1.  User creates a profile and sets a realistic weekly workout goal.
2.  User logs workouts over several weeks.
3.  Attendance begins to decline and the user reports lower motivation.
4.  ARC detects the change relative to the user's baseline.
5.  Dashboard explains the signals behind the risk estimate.
6.  ARC suggests a smaller weekly target or a more realistic workout
    time.
7.  User accepts or rejects the suggestion.
8.  Application records feedback and displays subsequent consistency.

Use sample or synthetic records only when clearly labelled. Do not
present simulated outcomes as real user results.

## 12. Recommended MVP Scope

  Feature                                            MVP decision
  -------------------------------------------------- -----------------
  User goals and onboarding                          Essential
  Workout logging                                    Essential
  Consistency dashboard                              Essential
  Behavioural feature extraction                     Essential
  Drop-off warning using rules or a baseline model   Essential
  Personalised intervention                          Essential
  Intervention feedback                              High priority
  Weekly challenges                                  If time permits
  Friends' accountability groups                     Optional
  Push notifications                                 Optional
  Model that learns intervention effectiveness       Future work
  Medical or injury diagnosis                        Out of scope

## 13. Final Project Pitch

**ARC is an AI-assisted fitness consistency platform that identifies
early behavioural signs of workout drop-off and responds with
personalised, achievable interventions. By learning each user's routine,
analysing changes in attendance and motivation, and adapting its
recommendations, ARC aims to help people maintain sustainable fitness
habits beyond the initial excitement of a new goal. Built using AWS
services, it combines behavioural analytics, machine learning, and
cloud-based application infrastructure to address a common problem in
long-term fitness engagement.**

### One-line pitch

**"ARC doesn't just track your workouts. It helps you stay consistent
when motivation fades."**
