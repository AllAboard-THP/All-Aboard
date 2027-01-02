"use client";

import { type ComponentPropsWithoutRef, useState } from "react";
import { useTranslations } from "next-intl";

import { useLegacyLabels } from "@allaboard/ui/i18n/storybook-locale";
import { LandingPageShell } from "@allaboard/ui/patterns/landing-page-shell";

import { Link, useRouter } from "@/i18n/navigation";
import styles from "./landing-experience.module.css";
import { LandingHoneycombRibbon } from "./landing-honeycomb-ribbon";

const THREAD_VIEWS = ["request", "reply"] as const;
const FEED_ITEMS = ["first", "second", "third"] as const;
const MENTOR_STEPS = ["request", "context", "guidance"] as const;

// The slot keeps the scroll distance and anchor in the document when the
// ribbon pins the section to the viewport.
function LandingPanel({ id, ...props }: ComponentPropsWithoutRef<"section">) {
  return (
    <div id={id} className={styles.slot}>
      <section {...props} />
    </div>
  );
}

export function LandingPresentationPage() {
  const router = useRouter();
  const labels = useLegacyLabels();
  const t = useTranslations("landingExperience");
  const [threadView, setThreadView] = useState<(typeof THREAD_VIEWS)[number]>("request");

  return (
    <LandingPageShell
      labels={labels}
      background="none"
      className={styles.shell}
      onSignInClick={() => router.push("/login")}
      onSignUpClick={() => router.push("/register")}
      onLogoClick={() => router.push("/")}
    >
      <div className={styles.page} data-testid="landing-presentation-body">
        <LandingHoneycombRibbon className={styles.ribbon} replying={threadView === "reply"} />
        <LandingPanel data-ribbon-stop aria-labelledby="landing-title">
          <div className={styles.heroInner}>
            <div className={styles.heroCopy}>
              <h1 id="landing-title">
                {t("hero.lead")}{" "}
                <span>{t("hero.accent")}</span>
              </h1>
              <p>{t("hero.description")}</p>
              <a className={styles.discover} href="#parcours">
                <span className={styles.downArrow} aria-hidden="true">↓</span>
                {t("hero.discover")}
              </a>
            </div>
          </div>
        </LandingPanel>

        <div className={styles.journey} id="parcours">
          <div className={`${styles.bank} ${styles.bankRight}`} data-ribbon-stop>
            <LandingPanel className={styles.chapter} data-reveal aria-labelledby="landing-ask">
              <div className={styles.chapterCopy}>
                <h2 id="landing-ask">{t("ask.title")}</h2>
                <p>{t("ask.description")}</p>
                <p>{t("ask.detail")}</p>
              </div>
              <div className={styles.threadField}>
                <div className={styles.thread} data-ribbon-destination>
                  <div className={styles.threadHeader}>
                    <span className={styles.cardLabel}>{t("ask.example")}</span>
                    <span className={styles.threadSubject}>JavaScript</span>
                  </div>
                  <div className={styles.threadChoices} role="group" aria-label={t("ask.views")}>
                    {THREAD_VIEWS.map((view) => (
                      <button
                        key={view}
                        type="button"
                        aria-pressed={view === threadView}
                        aria-controls="landing-thread-message"
                        onClick={() => setThreadView(view)}
                      >
                        {t(`ask.${view}.label`)}
                      </button>
                    ))}
                  </div>
                  <div className={styles.threadBody} id="landing-thread-message" aria-live="polite">
                    <h3>{t(`ask.${threadView}.title`)}</h3>
                    <p>{t(`ask.${threadView}.message`)}</p>
                    <code>{threadView === "request" ? "items.filter(item => item.active)" : "const items = data?.items ?? [];"}</code>
                  </div>
                </div>
              </div>
            </LandingPanel>

            <LandingPanel className={styles.chapter} data-reveal aria-labelledby="landing-community">
              <div className={styles.chapterCopy}>
                <h2 id="landing-community">{t("community.title")}</h2>
                <p>{t("community.description")}</p>
                <p>{t("community.detail")}</p>
              </div>
              <div className={styles.feed}>
                <h3>{t("community.example")}</h3>
                <ul>
                  {FEED_ITEMS.map((item) => (
                    <li key={item}>
                      <span className={styles.feedNode} aria-hidden="true" />
                      <div>
                        <span className={styles.feedSubject}>{t(`community.${item}.subject`)}</span>
                        <p>{t(`community.${item}.title`)}</p>
                        {item === "first" && <span className={styles.feedResult}>{t("community.first.result")}</span>}
                      </div>
                      <span className={styles.feedStatus}>{t(`community.${item}.status`)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </LandingPanel>
          </div>

          <div className={styles.bank} data-ribbon-stop>
            <LandingPanel className={styles.chapter} data-reveal aria-labelledby="landing-mentor">
              <div className={styles.chapterCopy}>
                <h2 id="landing-mentor">{t("mentor.title")}</h2>
                <p>{t("mentor.description")}</p>
                <p>{t("mentor.detail")}</p>
              </div>
              <div className={styles.mentorField}>
                <ol className={styles.mentorSteps} aria-label={t("mentor.example")}>
                  {MENTOR_STEPS.map((step) => (
                    <li key={step}>
                      <span className={styles.mentorNode} aria-hidden="true" />
                      <div>
                        <h3>{t(`mentor.${step}.title`)}</h3>
                        <p>{t(`mentor.${step}.description`)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </LandingPanel>

            <LandingPanel className={styles.chapter} data-reveal aria-labelledby="landing-progress">
              <div className={styles.chapterCopy}>
                <h2 id="landing-progress">{t("progress.title")}</h2>
                <p>{t("progress.description")}</p>
                <p>{t("progress.detail")}</p>
              </div>
              <div className={styles.progressField}>
                <div className={styles.progressMark} aria-hidden="true">+1</div>
                <div className={styles.progressCard}>
                  <span className={styles.cardLabel}>{t("progress.example")}</span>
                  <h3>JavaScript</h3>
                  <p>{t("progress.validation")}</p>
                </div>
              </div>
            </LandingPanel>
          </div>
        </div>

        <LandingPanel className={styles.end} data-ribbon-stop id="rejoindre" aria-labelledby="landing-join">
          <div className={styles.endCopy}>
            <h2 id="landing-join">{t("join.title")}</h2>
            <p>{t("join.description")}</p>
            <Link className={styles.join} href="/register">
              {t("join.cta")} <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </LandingPanel>
      </div>
    </LandingPageShell>
  );
}
