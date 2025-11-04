// web-gateway/public/main.js
// React-free bundlerless SPA that consumes the Express proxy endpoints.

import React from "react";
import ReactDOMClient from "react-dom/client";

const { useMemo, useState } = React;

const h = React.createElement;

const featureCards = [
  {
    title: "겨울 내전 시리즈",
    description:
      "매일 10회 이상 진행되는 스크림과 맞춤 팀 빌딩으로 한파 같은 솔로 랭크를 녹여 드립니다."
  },
  {
    title: "데이터 기반 코칭",
    description:
      "Railway 백엔드에서 수집한 내전 기록을 분석하여 플레이어별 맞춤 피드백을 제공합니다."
  },
  {
    title: "눈송이 리워드",
    description:
      "경기 결과를 업로드하면 눈송이 포인트가 적립되고, 시즌 한정 굿즈로 교환할 수 있어요."
  },
  {
    title: "크로스 플랫폼",
    description:
      "디코봇, Cloud Run 웹, Railway API가 유기적으로 연결되어 언제든 팀을 구성할 수 있습니다."
  }
];

const seasonalHighlights = [
  {
    title: "눈송이 이벤트 진행 중",
    description: "승리 시 포인트 두 배! 12월 한정 보너스 포인트부터 챙겨가세요."
  },
  {
    title: "윈터 컵 조기 등록",
    description: "12월 말 토너먼트를 위해 팀을 구성하고 Discord에서 사전 등록하세요."
  },
  {
    title: "신입 환영 오리엔테이션",
    description: "주 3회 진행되는 신규 멤버 OT에서 운영 정책과 커뮤니티 문화를 안내합니다."
  }
];

const statHighlights = [
  { label: "이번 시즌 MVP", value: "SNOWQUEEN" },
  { label: "기록된 경기 수", value: "1,248" },
  { label: "평균 동시 접속", value: "32명" }
];

const App = () => {
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState(null);
  const [isHealthLoading, setIsHealthLoading] = useState(false);

  const [balance, setBalance] = useState(null);
  const [balanceError, setBalanceError] = useState(null);
  const [isBalanceLoading, setIsBalanceLoading] = useState(false);

  const healthButtonLabel = useMemo(() => (isHealthLoading ? "확인 중..." : "/api/health 호출"), [
    isHealthLoading
  ]);

  const balanceButtonLabel = useMemo(
    () => (isBalanceLoading ? "불러오는 중..." : "마지막 팀 밸런스 확인"),
    [isBalanceLoading]
  );

  const callHealth = async () => {
    setIsHealthLoading(true);
    setHealthError(null);
    try {
      const response = await fetch("/api/health", { headers: { Accept: "application/json" } });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      setHealth({ status: response.status, payload, checkedAt: new Date().toISOString() });
    } catch (error) {
      setHealthError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsHealthLoading(false);
    }
  };

  const callBalance = async () => {
    setIsBalanceLoading(true);
    setBalanceError(null);
    try {
      const response = await fetch("/api/last-balance-result", {
        headers: { Accept: "application/json" }
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      setBalance(payload);
    } catch (error) {
      setBalanceError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsBalanceLoading(false);
    }
  };

  const renderStatusMeta = (status) =>
    h(
      "div",
      { className: "status-meta" },
      h(
        "span",
        null,
        h("strong", null, "응답 코드"),
        `: ${status?.status ?? "대기중"}`
      ),
      status?.checkedAt
        ? h(
            "span",
            null,
            h("strong", null, "확인 시각"),
            `: ${new Date(status.checkedAt).toLocaleString("ko-KR", { hour12: false })}`
          )
        : null
    );

  const statusPayload = health?.payload ?? { message: "Railway API 상태를 확인하려면 호출하세요." };

  const balancePayload = balance?.payload ?? balance ?? {
    message: "아직 수신된 밸런스 결과가 없습니다. 디코봇이 /discord/webhook 으로 POST 하면 나타납니다."
  };

  return h(
    React.Fragment,
    null,
    h(
      "header",
      { className: "hero" },
      h("span", { className: "hero-badge" }, "WINTER SEASON 2025"),
      h("h1", { className: "hero-title" }, "롤다방 겨울 랭크 캠프"),
      h(
        "p",
        { className: "hero-subtitle" },
        "Cloud Run 프록시와 Railway 백엔드를 연결해 디코봇이 기록한 팀 밸런스 결과를 언제든 조회할 수 있습니다."
      ),
      h(
        "div",
        { className: "cta-group" },
        h(
          "button",
          { className: "primary-button", onClick: callHealth, disabled: isHealthLoading },
          healthButtonLabel
        ),
        h(
          "button",
          { className: "ghost-link", onClick: callBalance, disabled: isBalanceLoading },
          balanceButtonLabel
        )
      ),
      h(
        "div",
        { className: "stat-row" },
        statHighlights.map((stat) =>
          h(
            "div",
            { key: stat.label, className: "stat-pill" },
            h("strong", null, stat.value),
            h("span", null, stat.label)
          )
        )
      )
    ),
    h(
      "section",
      { className: "section" },
      h("h2", { className: "section-title" }, "Railway 백엔드 상태"),
      h(
        "p",
        { className: "section-description" },
        "Cloud Run 서버에서 Railway 백엔드로 프록시 요청을 보내 CORS 문제 없이 상태를 점검합니다."
      ),
      h(
        "div",
        {
          className: ["status-card", healthError ? "is-error" : health ? "is-ok" : null]
            .filter(Boolean)
            .join(" ")
        },
        renderStatusMeta(health),
        healthError ? h("div", { className: "error-banner" }, healthError) : null,
        h("pre", { className: "status-payload" }, JSON.stringify(statusPayload, null, 2))
      )
    ),
    h(
      "section",
      { className: "section" },
      h("h2", { className: "section-title" }, "마지막 팀 밸런스 결과"),
      h(
        "p",
        { className: "section-description" },
        "디코봇에서 받은 최근 결과를 메모리에 저장해 두었다가 언제든 다시 확인할 수 있어요."
      ),
      h(
        "div",
        {
          className: ["status-card", balanceError ? "is-error" : balance ? "is-ok" : null]
            .filter(Boolean)
            .join(" ")
        },
        balance?.receivedAt
          ? h(
              "div",
              { className: "status-meta" },
              h(
                "span",
                null,
                h("strong", null, "수신 시각"),
                `: ${new Date(balance.receivedAt).toLocaleString("ko-KR", { hour12: false })}`
              )
            )
          : null,
        balanceError ? h("div", { className: "error-banner" }, balanceError) : null,
        h("pre", { className: "status-payload" }, JSON.stringify(balancePayload, null, 2))
      )
    ),
    h(
      "section",
      { className: "section" },
      h("h2", { className: "section-title" }, "겨울 시즌 하이라이트"),
      h(
        "p",
        { className: "section-description" },
        "Railway 백엔드가 정리한 데이터를 기반으로 준비한 이번 시즌 콘텐츠를 소개합니다."
      ),
      h(
        "div",
        { className: "feature-grid" },
        featureCards.map((card) =>
          h(
            "article",
            { key: card.title, className: "feature-card" },
            h("h3", null, card.title),
            h("p", null, card.description)
          )
        )
      )
    ),
    h(
      "section",
      { className: "section" },
      h("h2", { className: "section-title" }, "다가오는 일정"),
      h(
        "div",
        { className: "season-grid" },
        seasonalHighlights.map((item) =>
          h(
            "article",
            { key: item.title, className: "season-card" },
            h("h4", null, item.title),
            h("p", null, item.description)
          )
        )
      )
    ),
    h(
      "footer",
      { className: "footer" },
      "© ",
      new Date().getFullYear(),
      " 롤다방 커뮤니티 — Cloud Run x Railway Winter Edition"
    )
  );
};

const container = document.getElementById("root");

if (!container) {
  throw new Error("Failed to find #root container");
}

const root = ReactDOMClient.createRoot(container);
root.render(h(App));

