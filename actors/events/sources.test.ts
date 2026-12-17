// Fixtures are trimmed copies of each cafe's list markup (2026-12-17).
import { describe, expect, it } from "vitest";
import { addDays, findDates, kstToday, parsePeriod } from "./dates";
import { selectCurrentEvents } from "./filter";
import {
  type CafeEvent,
  parseCoffeebean,
  parseCompose,
  parseEdiya,
  parseGongcha,
  parseHollys,
  parseMegaList,
  parseMegaPostDate,
  parsePaik,
  parsePaulbassett,
  parseStarbucks,
  parseTheventi,
  parseTomntoms,
} from "./sources";

describe("dates", () => {
  it("reads the formats the cafes use", () => {
    expect(findDates("2026.12.15(화) ~ 2026.12.18(금)")).toEqual([
      "2026-12-15",
      "2026-12-18",
    ]);
    expect(findDates("기간 : 2026년 11월 27일 ~ 2026년 12월 31일")).toEqual([
      "2026-11-27",
      "2026-12-31",
    ]);
    expect(findDates("<!-- <span>26.12.10 ~ 27.02.24</span> -->")).toEqual([
      "2026-12-10",
      "2027-02-24",
    ]);
    expect(parsePeriod("2026-12-16 ~ ")).toEqual({
      startDate: "2026-12-16",
      endDate: undefined,
    });
  });

  it("uses the Korean calendar day", () => {
    // 2026-12-16 23:00 UTC is already the 17th in Korea.
    expect(kstToday(Date.parse("2026-12-16T23:00:00Z"))).toBe("2026-12-17");
    expect(addDays("2026-12-17", -45)).toBe("2026-11-02");
  });
});

describe("selectCurrentEvents", () => {
  const event = (overrides: Partial<CafeEvent>): CafeEvent => ({
    externalId: "1",
    kind: "event",
    title: "t",
    url: "https://example.com",
    ...overrides,
  });

  it("drops ended and old undated posts, newest first", () => {
    const result = selectCurrentEvents(
      [
        event({
          externalId: "ended",
          startDate: "2026-12-01",
          endDate: "2026-12-16",
        }),
        event({
          externalId: "ends-today",
          startDate: "2026-12-01",
          endDate: "2026-12-17",
        }),
        event({ externalId: "old-news", sortDate: "2026-10-01" }),
        event({ externalId: "new-news", sortDate: "2026-12-09" }),
        event({ externalId: "new-news", sortDate: "2026-12-09" }),
        event({ externalId: "no-date" }),
        event({
          externalId: "sold-out",
          startDate: "2026-09-01",
          endDate: "2999-12-31",
        }),
        event({
          externalId: "winners",
          title: "이벤트 당첨자 발표",
          sortDate: "2026-12-10",
        }),
      ],
      "2026-12-17"
    );
    expect(result.map((e) => e.externalId)).toEqual(["new-news", "ends-today"]);
  });
});

describe("parsers", () => {
  it("starbucks", () => {
    const json = JSON.stringify({
      list: [
        {
          pro_SEQ: 3499,
          title: "2026 WINTER e-FREQUENCY 이벤트 안내",
          start_DT: "2026-10-15",
          end_DT: "2026-12-31",
          view_SDT1: "2026-10-22",
          view_EDT1: "2026-12-31",
        },
      ],
    });
    expect(parseStarbucks(json)).toEqual([
      {
        externalId: "3499",
        kind: "event",
        title: "2026 WINTER e-FREQUENCY 이벤트 안내",
        url: "https://www.starbucks.co.kr/whats_new/campaign_view.do?pro_seq=3499",
        startDate: "2026-10-22",
        endDate: "2026-12-31",
      },
    ]);
  });

  it("mega list and post date", () => {
    const html = `<div class="cont_list cont_gallery_list board_list_gallery"><ul>
      <li><a href="detail/?YmJzX2lkeD03MzAmYmJzX2NhdGVnb3J5PTMmYmJzX2RldGFpbF9jYXRlZ29yeT0mYmJzX3BhZ2U9MQ==">
        <div class="cont_text cont_text_title"><div class="text text1"> [이벤트] 우주급 겨울 신메뉴 출시 </div></div>
        <div class="cont_text_info"> 메가MGC커피 </div></a></li></ul></div>`;
    expect(parseMegaList(html)).toEqual([
      {
        externalId: "730",
        title: "[이벤트] 우주급 겨울 신메뉴 출시",
        url: "https://www.mega-mgccoffee.com/bbs/detail/?YmJzX2lkeD03MzAmYmJzX2NhdGVnb3J5PTMmYmJzX2RldGFpbF9jYXRlZ29yeT0mYmJzX3BhZ2U9MQ==",
      },
    ]);
    expect(
      parseMegaPostDate(
        '<div class="board_detail_title_info"><span> 구분 일반 </span><span> 작성자 메가MGC커피 </span><span> 작성일 2026-12-09 </span></div>'
      )
    ).toBe("2026-12-09");
  });

  it("decodes titles escaped twice", () => {
    const html = `<div class="board_list_gallery"><ul><li><a href="detail/?YmJzX2lkeD03Mjk="><div class="cont_text_title">[출시] NEW! 머그컵&amp;amp;텀블러 출시</div></a></li></ul></div>`;
    expect(parseMegaList(html)[0]?.title).toBe(
      "[출시] NEW! 머그컵&텀블러 출시"
    );
  });

  it("compose", () => {
    const html = `<ul class="webzine_h"><li class="webzine_h_style2"><a href="https://composecoffee.com/event/368101" class="doc_link">
      <div class="doc_title">Yellow Holiday 세트 할인 프로모션</div>
      <div class="doc_info"><span class="readed_count">조회 34,503</span><span class="regdate">2026-12-01 09:39</span></div></a></li>
      <li><a href="https://composecoffee.com/event/345805" class="doc_link"><div class="doc_title">Yellow Holiday 출시</div><span class="regdate">2026-11-17 09:10</span></a></li></ul>`;
    expect(parseCompose(html)).toEqual([
      {
        externalId: "368101",
        kind: "event",
        title: "Yellow Holiday 세트 할인 프로모션",
        url: "https://composecoffee.com/event/368101",
        sortDate: "2026-12-01",
      },
      {
        externalId: "345805",
        kind: "news",
        title: "Yellow Holiday 출시",
        url: "https://composecoffee.com/event/345805",
        sortDate: "2026-11-17",
      },
    ]);
  });

  it("paik keeps 소식 and 이벤트, not 공지", () => {
    const row = (subject: string, slug: string, title: string, date: string) =>
      `<tr><td class="num">1</td><td class="subject">${subject}</td><td class="tit"><a href="https://paikdabang.com/post_news/${slug}/">${title}</a></td><td class="date">${date}</td><td class="view">1</td></tr>`;
    const html = `<table><tbody>${row("소식", "deep-latte", "시그니처 딥라떼 출시", "2026-11-04")}${row("이벤트", "%eb%b9%bd", "아메리카노 1천원", "2026-08-19")}${row("공지", "hours", "영업시간 안내", "2026-12-01")}</tbody></table>`;
    expect(parsePaik(html)).toEqual([
      {
        externalId: "/post_news/deep-latte/",
        kind: "news",
        title: "시그니처 딥라떼 출시",
        url: "https://paikdabang.com/post_news/deep-latte/",
        sortDate: "2026-11-04",
      },
      {
        externalId: "/post_news/%eb%b9%bd/",
        kind: "event",
        title: "아메리카노 1천원",
        url: "https://paikdabang.com/post_news/%eb%b9%bd/",
        sortDate: "2026-08-19",
      },
    ]);
  });

  it("ediya", () => {
    const html = `<ul class="board_e"><li><div class="board_e_img"><a href="?tb_name=event&amp;bbs_section=view&amp;Ctg=&amp;page=1&amp;idx=461"><img alt="x"></a></div>
      <dl class="board_e_con"><dt> <a href="?tb_name=event&amp;bbs_section=view&amp;Ctg=&amp;page=1&amp;idx=461">이디야 X 데못죽 콜라보 한눈에 보기</a></dt>
      <dd><span class="blue_txt">기간 : </span>2026년 11월 27일 ~ 2026년 12월 31일</dd></dl></li></ul>`;
    expect(parseEdiya(html)).toEqual([
      {
        externalId: "461",
        kind: "event",
        title: "이디야 X 데못죽 콜라보 한눈에 보기",
        url: "https://ediya.com/contents/event.html?tb_name=event&bbs_section=view&Ctg=&page=1&idx=461",
        startDate: "2026-11-27",
        endDate: "2026-12-31",
      },
    ]);
  });

  it("coffeebean", () => {
    const html = `<ul><li><a href="view.asp?seq=449&amp;page=1&amp;category=1&amp;viewMode=1"><p class="txt_box"><span class="tit">2026 12 설향 딸기 신규 음료 5종</span></p></a></li>
      <li><a href="https://www.coffeebeankorea.com/news/view.asp?seq=449&page=1"><span class="tit">2026 12 설향 딸기 신규 음료 5종</span></a></li></ul>`;
    expect(parseCoffeebean(html)).toEqual([
      {
        externalId: "449",
        kind: "news",
        title: "설향 딸기 신규 음료 5종",
        url: "https://www.coffeebeankorea.com/news/view.asp?seq=449",
        sortDate: "2026-12-01",
      },
    ]);
  });

  it("hollys", () => {
    const html = `<div class="event_listBox"><a href="#" onclick="javascript:onDetail(579); return false;"><img></a>
      <dl class="event_list"><dt><a href="#" onclick="javascript:onDetail(579); return false;"><span style=""><span class="sort">매장이벤트</span>Remind Me of Us, 할리스 × 리센느 한정판 콜라보 MD 공개 </span></a></dt>
      <dd class="event_date"><span>공지 기간</span>2026-11-25 ~ 2026-12-31</dd></dl></div>`;
    expect(parseHollys(html)).toEqual([
      {
        externalId: "579",
        kind: "event",
        title: "Remind Me of Us, 할리스 × 리센느 한정판 콜라보 MD 공개",
        url: "https://www.hollys.co.kr/news/event/view.do?idx=579",
        startDate: "2026-11-25",
        endDate: "2026-12-31",
      },
    ]);
  });

  it("paul bassett reads periods from comments and skips ended posts", () => {
    const item = (seq: number, title: string, period: string) =>
      `<li><a href="/whatsNews/event/View.pb?eventSeq=${seq}"><div class="txtArea"><strong>${title}</strong> <!-- <span class="date">${period}</span> --> </div></a></li>`;
    const html = `<div class="eventList"><h2>새소식</h2><ul class="listStyleA">${item(4663, "[신제품] ALL ABOUT STRAWBERRY", "26.12.10 ~ 27.02.24")}</ul></div>
      <div class="eventList"><h2>종료된 소식</h2><ul class="listStyleA">${item(4600, "[이벤트] 끝난 이벤트", "26.11.19 ~ 26.11.24")}</ul></div>`;
    expect(parsePaulbassett(html)).toEqual([
      {
        externalId: "4663",
        kind: "news",
        title: "[신제품] ALL ABOUT STRAWBERRY",
        url: "https://www.baristapaulbassett.co.kr/whatsNews/event/View.pb?eventSeq=4663",
        startDate: "2026-12-10",
        endDate: "2027-02-24",
      },
    ]);
  });

  it("the venti", () => {
    const html = `<ul class="img_board_list row type_a"><li class="item"><a href="/new2022/news/event.html?bmain=view&uid=319&mode=">
      <div class="txt_box"><p class="tit">[프로모션] 퍼즐완성하고 지훈이 만나Go!</p><p class="date"><span>이벤트기간 : </span>2026-12-16 ~ 2027-01-05</p></div></a></li></ul>`;
    expect(parseTheventi(html)).toEqual([
      {
        externalId: "319",
        kind: "event",
        title: "[프로모션] 퍼즐완성하고 지훈이 만나Go!",
        url: "https://www.theventi.co.kr/new2022/news/event.html?bmain=view&uid=319&mode=",
        startDate: "2026-12-16",
        endDate: "2027-01-05",
      },
    ]);
  });

  it("gong cha", () => {
    const html = `<div class="event-list"><ul><li><div class="figure"><a href="/brand/content/eventdetail?seq=696&keyword=&status=&scroll=y"><img></a></div>
      <div class="event-text"><div class="text-a"><a href="/brand/content/eventdetail?seq=696&keyword=&status=&scroll=y"><div class="title "><p class="t1"> 12.15 현대 H.Point 하이라이트 공차 인기 밀크티 2종(L) 1+1 쿠폰 증정 </p></div>
      <p class="t2">2026.12.15(화) ~ 2026.12.18(금)</p></a></div></div></li></ul></div>`;
    expect(parseGongcha(html)).toEqual([
      {
        externalId: "696",
        kind: "event",
        title:
          "12.15 현대 H.Point 하이라이트 공차 인기 밀크티 2종(L) 1+1 쿠폰 증정",
        url: "https://www.gong-cha.co.kr/brand/content/eventdetail?seq=696",
        startDate: "2026-12-15",
        endDate: "2026-12-18",
      },
    ]);
  });

  it("tom n toms keeps active events", () => {
    const json = JSON.stringify({
      code: "0000",
      data: {
        elements: [
          {
            id: 279,
            isActive: true,
            title: "Thanks, Pretzel 캠페인 (일부매장)",
            startDate: "2026-11-18",
            endDate: "2026-12-31",
          },
          {
            id: 275,
            isActive: false,
            title: "연극 <렁스> 티켓 프로모션 (종료)",
            startDate: "2026-05-21",
            endDate: "2026-06-14",
          },
        ],
      },
    });
    expect(parseTomntoms(json)).toEqual([
      {
        externalId: "279",
        kind: "event",
        title: "Thanks, Pretzel 캠페인 (일부매장)",
        url: "https://www.tomntoms.com/event/279",
        startDate: "2026-11-18",
        endDate: "2026-12-31",
      },
    ]);
  });
});
