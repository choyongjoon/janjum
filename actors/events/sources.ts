// Where each cafe posts its events, promotions and new-product news, and how
// to read the list. Only titles, dates and links are kept: the posts
// themselves stay on the cafe's site.
//
// Every list here is allowed by the site's robots.txt (checked 2026-12-17).
// Twosome is left out: its robots.txt disallows everything.

import { load } from "cheerio";
import { fetchText } from "../crawler/httpUtils";
import { trustTomntomsIntermediate } from "../crawler/tomntomsCa";
import { findDates, isoDate, parsePeriod } from "./dates";

export type CafeEventKind = "event" | "news";

export interface CafeEvent {
  endDate?: string;
  externalId: string;
  kind: CafeEventKind;
  /** startDate, else the post date (YYYY-MM-DD). */
  sortDate?: string;
  startDate?: string;
  title: string;
  url: string;
}

export interface EventSource {
  /** Fetches and parses the cafe's current list. */
  collect: () => Promise<CafeEvent[]>;
  /** The list page people can open, for logs. */
  listUrl: string;
}

const MEGA_POST_DATE_PATTERN = /작성일\s*([\d-]+)/;
const COMPOSE_ID_PATTERN = /\/event\/(\d+)/;
const EDIYA_ID_PATTERN = /idx=(\d+)/;
const SEQ_ID_PATTERN = /seq=(\d+)/;
const HOLLYS_ID_PATTERN = /onDetail\((\d+)\)/;
const PAULBASSETT_ID_PATTERN = /eventSeq=(\d+)/;
const THEVENTI_ID_PATTERN = /uid=(\d+)/;

// Some boards escape titles twice ("&amp;amp;"), so cheerio's decoding still
// leaves an entity behind.
const LEFTOVER_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};
const LEFTOVER_ENTITY_PATTERN = /&(?:amp|lt|gt|quot|#39);/g;
const WHITESPACE_PATTERN = /\s+/g;

const clean = (text: string) =>
  text
    .replace(LEFTOVER_ENTITY_PATTERN, (entity) => LEFTOVER_ENTITIES[entity])
    .replace(WHITESPACE_PATTERN, " ")
    .trim();

const absolute = (href: string, base: string) => new URL(href, base).toString();

/** New-product posts are "news"; promotions, collabs and coupons are "event". */
const NEWS_TITLE_PATTERN = /\[(?:출시|신제품|출시안내|신메뉴)\]|신메뉴|출시/;

const kindFromTitle = (title: string): CafeEventKind =>
  NEWS_TITLE_PATTERN.test(title) ? "news" : "event";

// --- Starbucks: JSON list behind the event page ----------------------------

const STARBUCKS_BASE = "https://www.starbucks.co.kr";

interface StarbucksPromotion {
  end_DT?: string;
  pro_SEQ: number;
  start_DT?: string;
  title: string;
  view_EDT1?: string;
  view_SDT1?: string;
}

export const parseStarbucks = (json: string): CafeEvent[] => {
  const data = JSON.parse(json) as { list?: StarbucksPromotion[] };
  return (data.list ?? []).map((item) => {
    // view_* is what the event page shows; start_DT/end_DT is a fallback.
    const startDate = findDates(item.view_SDT1 || item.start_DT || "")[0];
    const endDate = findDates(item.view_EDT1 || item.end_DT || "")[0];
    return {
      externalId: String(item.pro_SEQ),
      kind: kindFromTitle(item.title),
      title: clean(item.title),
      url: `${STARBUCKS_BASE}/whats_new/campaign_view.do?pro_seq=${item.pro_SEQ}`,
      startDate,
      endDate,
    };
  });
};

// --- Mega: gallery board without dates; the date is on each post ----------

const MEGA_LIST_URL = "https://www.mega-mgccoffee.com/bbs/?bbs_category=3";
const MEGA_DETAIL_LIMIT = 12;

export const parseMegaList = (html: string) => {
  const $ = load(html);
  return $(".board_list_gallery li > a[href*='detail/']")
    .toArray()
    .flatMap((el) => {
      const href = $(el).attr("href") ?? "";
      const title = clean($(el).find(".cont_text_title").text());
      const query = href.split("?")[1] ?? "";
      let externalId = "";
      try {
        // The query is base64 of "bbs_idx=730&bbs_category=3&...".
        externalId =
          new URLSearchParams(Buffer.from(query, "base64").toString()).get(
            "bbs_idx"
          ) ?? "";
      } catch {
        externalId = "";
      }
      if (!(title && externalId)) {
        return [];
      }
      return [{ externalId, title, url: absolute(href, MEGA_LIST_URL) }];
    });
};

export const parseMegaPostDate = (html: string) => {
  const match = clean(load(html)(".board_detail_title_info").text()).match(
    MEGA_POST_DATE_PATTERN
  );
  return match ? findDates(match[1])[0] : undefined;
};

const collectMega = async (): Promise<CafeEvent[]> => {
  const posts = parseMegaList(await fetchText(MEGA_LIST_URL)).slice(
    0,
    MEGA_DETAIL_LIMIT
  );
  const events: CafeEvent[] = [];
  for (const post of posts) {
    const date = parseMegaPostDate(await fetchText(post.url));
    events.push({
      ...post,
      // "[이벤트] …", "[출시] …": the prefix is the board's own category.
      kind: kindFromTitle(post.title),
      sortDate: date,
    });
  }
  return events;
};

// --- Compose: XE webzine board ---------------------------------------------

const COMPOSE_LIST_URL = "https://composecoffee.com/event";

export const parseCompose = (html: string): CafeEvent[] => {
  const $ = load(html);
  return $("ul.webzine_h li a.doc_link")
    .toArray()
    .flatMap((el) => {
      const href = $(el).attr("href") ?? "";
      const title = clean($(el).find(".doc_title").text());
      const externalId = href.match(COMPOSE_ID_PATTERN)?.[1];
      if (!(title && externalId)) {
        return [];
      }
      return [
        {
          externalId,
          kind: kindFromTitle(title),
          title,
          url: absolute(href, COMPOSE_LIST_URL),
          sortDate: findDates($(el).find(".regdate").text())[0],
        },
      ];
    });
};

// --- Paik: WordPress table of 소식 / 이벤트 / 공지 ----------------------------

const PAIK_LIST_URL = "https://paikdabang.com/news/";

export const parsePaik = (html: string): CafeEvent[] => {
  const $ = load(html);
  return $("tbody tr")
    .toArray()
    .flatMap((el) => {
      const row = $(el);
      const category = clean(row.find("td.subject").text());
      const link = row.find("td.tit a");
      const href = link.attr("href") ?? "";
      const title = clean(link.text());
      // 공지 (notices) are store hours, policy changes and the like.
      if (!(title && href) || (category !== "소식" && category !== "이벤트")) {
        return [];
      }
      const url = absolute(href, PAIK_LIST_URL);
      return [
        {
          externalId: new URL(url).pathname,
          kind: category === "이벤트" ? "event" : "news",
          title,
          url,
          sortDate: findDates(row.find("td.date").text())[0],
        } satisfies CafeEvent,
      ];
    });
};

// --- Ediya: event board with periods ----------------------------------------

const EDIYA_LIST_URL = "https://ediya.com/contents/event.html?tb_name=event";

export const parseEdiya = (html: string): CafeEvent[] => {
  const $ = load(html);
  return $("ul.board_e > li")
    .toArray()
    .flatMap((el) => {
      const link = $(el).find("dt a");
      const href = link.attr("href") ?? "";
      const title = clean(link.text());
      const externalId = href.match(EDIYA_ID_PATTERN)?.[1];
      if (!(title && externalId)) {
        return [];
      }
      return [
        {
          externalId,
          kind: kindFromTitle(title),
          title,
          url: absolute(href, EDIYA_LIST_URL),
          ...parsePeriod($(el).find("dd").text()),
        },
      ];
    });
};

// --- Coffee Bean: 새소식 (new menus), titled "2026 12 …" ----------------------

const COFFEEBEAN_LIST_URL = "https://www.coffeebeankorea.com/news/list.asp";
const YEAR_MONTH_PREFIX = /^(\d{4})\s+(\d{1,2})\s+/;

export const parseCoffeebean = (html: string): CafeEvent[] => {
  const $ = load(html);
  return $("a[href*='view.asp?seq=']")
    .toArray()
    .flatMap((el) => {
      const href = $(el).attr("href") ?? "";
      const rawTitle = clean($(el).find(".tit").text());
      const externalId = href.match(SEQ_ID_PATTERN)?.[1];
      if (!(rawTitle && externalId)) {
        return [];
      }
      const yearMonth = rawTitle.match(YEAR_MONTH_PREFIX);
      return [
        {
          externalId,
          kind: "news",
          title: rawTitle.replace(YEAR_MONTH_PREFIX, ""),
          url: `https://www.coffeebeankorea.com/news/view.asp?seq=${externalId}`,
          sortDate: yearMonth
            ? isoDate(Number(yearMonth[1]), Number(yearMonth[2]), 1)
            : undefined,
        } satisfies CafeEvent,
      ];
    })
    .filter(
      (event, index, all) =>
        all.findIndex((e) => e.externalId === event.externalId) === index
    );
};

// --- Hollys: event list with posting periods --------------------------------

export const parseHollys = (html: string): CafeEvent[] => {
  const $ = load(html);
  return $(".event_listBox")
    .toArray()
    .flatMap((el) => {
      const box = $(el);
      const onclick = box.find("dt a").attr("onclick") ?? "";
      const externalId = onclick.match(HOLLYS_ID_PATTERN)?.[1];
      const titleEl = box.find("dt a > span").first().clone();
      titleEl.find(".sort").remove();
      const title = clean(titleEl.text());
      if (!(title && externalId)) {
        return [];
      }
      return [
        {
          externalId,
          kind: kindFromTitle(title),
          title,
          url: `https://www.hollys.co.kr/news/event/view.do?idx=${externalId}`,
          ...parsePeriod(box.find(".event_date").text()),
        },
      ];
    });
};

// --- Paul Bassett: 새소식 list; periods are in HTML comments -----------------

const PAULBASSETT_LIST_URL =
  "https://www.baristapaulbassett.co.kr/whatsNews/event/List.pb";

export const parsePaulbassett = (html: string): CafeEvent[] => {
  const $ = load(html);
  // The first list is current posts; the second is "종료된 소식".
  return $(".eventList")
    .first()
    .find("li > a[href*='eventSeq=']")
    .toArray()
    .flatMap((el) => {
      const href = $(el).attr("href") ?? "";
      const title = clean($(el).find("strong").text());
      const externalId = href.match(PAULBASSETT_ID_PATTERN)?.[1];
      if (!(title && externalId)) {
        return [];
      }
      return [
        {
          externalId,
          kind: kindFromTitle(title),
          title,
          url: absolute(href, PAULBASSETT_LIST_URL),
          ...parsePeriod($(el).find(".txtArea").html() ?? ""),
        },
      ];
    });
};

// --- The Venti: image board of ongoing events -------------------------------

const THEVENTI_LIST_URL = "https://www.theventi.co.kr/new2022/news/event.html";

export const parseTheventi = (html: string): CafeEvent[] => {
  const $ = load(html);
  return $("ul.img_board_list li.item > a")
    .toArray()
    .flatMap((el) => {
      const href = $(el).attr("href") ?? "";
      const title = clean($(el).find(".tit").text());
      const externalId = href.match(THEVENTI_ID_PATTERN)?.[1];
      if (!(title && externalId)) {
        return [];
      }
      return [
        {
          externalId,
          kind: kindFromTitle(title),
          title,
          url: absolute(href, THEVENTI_LIST_URL),
          ...parsePeriod($(el).find(".date").text()),
        },
      ];
    });
};

// --- Gong cha: event list -----------------------------------------------------

export const parseGongcha = (html: string): CafeEvent[] => {
  const $ = load(html);
  return $(".event-list li")
    .toArray()
    .flatMap((el) => {
      const link = $(el).find(".event-text a");
      const externalId = (link.attr("href") ?? "").match(SEQ_ID_PATTERN)?.[1];
      const title = clean($(el).find(".t1").text());
      if (!(title && externalId)) {
        return [];
      }
      return [
        {
          externalId,
          kind: kindFromTitle(title),
          title,
          url: `https://www.gong-cha.co.kr/brand/content/eventdetail?seq=${externalId}`,
          ...parsePeriod($(el).find(".t2").text()),
        },
      ];
    });
};

// --- Tom N Toms: JSON API behind the event page -----------------------------

const TOMNTOMS_API_URL = "https://www.tomntoms.com/api/v1/post/event";
const TOMNTOMS_PAGES = 2; // 6 posts a page, ongoing ones first

interface TomntomsEvent {
  endDate?: string;
  id: number;
  isActive: boolean;
  startDate?: string;
  title: string;
}

export const parseTomntoms = (json: string): CafeEvent[] => {
  const data = JSON.parse(json) as {
    data?: { elements?: TomntomsEvent[] };
  };
  return (data.data?.elements ?? [])
    .filter((item) => item.isActive)
    .map((item) => {
      const title = clean(item.title);
      return {
        externalId: String(item.id),
        kind: kindFromTitle(title),
        title,
        url: `https://www.tomntoms.com/event/${item.id}`,
        startDate: findDates(item.startDate ?? "")[0],
        endDate: findDates(item.endDate ?? "")[0],
      };
    });
};

const collectTomntoms = async () => {
  // The site omits its intermediate certificate (see tomntomsCa.ts).
  trustTomntomsIntermediate();
  const events: CafeEvent[] = [];
  for (let page = 1; page <= TOMNTOMS_PAGES; page++) {
    events.push(
      ...parseTomntoms(
        await fetchText(`${TOMNTOMS_API_URL}?page=${page}&search=`)
      )
    );
  }
  return events;
};

// -----------------------------------------------------------------------------

const fromPage =
  (url: string, parse: (html: string) => CafeEvent[]) => async () =>
    parse(await fetchText(url));

export const EVENT_SOURCES: Record<string, EventSource> = {
  starbucks: {
    listUrl: `${STARBUCKS_BASE}/whats_new/campaign_list.do`,
    collect: async () =>
      parseStarbucks(
        await fetchText(`${STARBUCKS_BASE}/whats_new/getIngList.do`, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: "MENU_CD=all&WEB_XPSR_YN=Y",
        })
      ),
  },
  mega: { listUrl: MEGA_LIST_URL, collect: collectMega },
  compose: {
    listUrl: COMPOSE_LIST_URL,
    collect: fromPage(COMPOSE_LIST_URL, parseCompose),
  },
  paik: { listUrl: PAIK_LIST_URL, collect: fromPage(PAIK_LIST_URL, parsePaik) },
  ediya: {
    listUrl: EDIYA_LIST_URL,
    collect: fromPage(EDIYA_LIST_URL, parseEdiya),
  },
  coffeebean: {
    listUrl: COFFEEBEAN_LIST_URL,
    collect: fromPage(COFFEEBEAN_LIST_URL, parseCoffeebean),
  },
  hollys: {
    listUrl: "https://www.hollys.co.kr/news/event/list.do",
    collect: fromPage(
      "https://www.hollys.co.kr/news/event/list.do",
      parseHollys
    ),
  },
  paulbassett: {
    listUrl: PAULBASSETT_LIST_URL,
    collect: fromPage(PAULBASSETT_LIST_URL, parsePaulbassett),
  },
  theventi: {
    listUrl: THEVENTI_LIST_URL,
    collect: fromPage(THEVENTI_LIST_URL, parseTheventi),
  },
  gongcha: {
    listUrl: "https://www.gong-cha.co.kr/brand/content/eventlist",
    collect: fromPage(
      "https://www.gong-cha.co.kr/brand/content/eventlist",
      parseGongcha
    ),
  },
  tomntoms: {
    listUrl: "https://www.tomntoms.com/event",
    collect: collectTomntoms,
  },
};
