import React, { useState, useEffect, useRef } from "react";
import {
  Mail,
  Inbox,
  Send,
  FileText,
  Star,
  Flag,
  CircleAlert,
  MailOpen,
  Clock,
  Archive,
  Trash2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  SlidersHorizontal,
  RefreshCw,
  MoreHorizontal,
  Paperclip,
  Reply,
  Forward,
  Tag,
  CalendarDays,
  Users,
  Settings,
  HelpCircle,
  Check,
  CheckCheck,
  X,
  ArrowUpRight,
  Download,
  PanelRight,
  PanelLeftClose,
  PanelLeftOpen,
  Leaf,
  ExternalLink,
  LogOut,
  Sun,
  Moon,
  MapPin,
  Video,
  Menu,
  Bell,
  Pencil,
  Folder,
  Smile,
  Bold,
  Italic,
  Underline,
} from "lucide-react";
import {
  initialMail,
  initialContacts,
  initialEvents,
  removeDemoRecords,
} from "./data";
import RichTextEditor from "./RichTextEditor";
import EmailBody from "./EmailBody";
import LabelManager from "./LabelManager";
import {
  cleanEditorHtml,
  htmlToText,
  textToHtml,
  withSignature,
  messagePreview,
} from "./mailHtml";
import ColumnResizer from "./ColumnResizer";
import Agenda from "./Agenda.jsx";
import TodoSidebar from "./TodoSidebar.jsx";
import SidebarSwitch from "./SidebarSwitch.jsx";
import EventEditor from "./EventEditor.jsx";
import ModalFrame from "./ModalFrame.jsx";
import { retainUnsynced } from "./syncState.js";
import EventDetails from "./EventDetails.jsx";
import CalendarReminders from "./CalendarReminders.jsx";
import CalendarSchedule from "./CalendarSchedule.jsx";
import CalendarMonth from "./CalendarMonth.jsx";
import HolidayImport from "./HolidayImport.jsx";
import { HOLIDAY_REGIONS, mergeHolidays } from "./holidays.js";
import { durationFromEnd } from "./eventTiming.js";
import { movePeriod, periodTitle } from "./calendarView.js";
import {
  agendaSizing,
  dateKey,
  DEFAULT_AGENDA_WIDTH,
} from "./agenda.js";
import { DEFAULT_COLUMNS, columnLayout, columnLimits } from "./layout";
const initials = (n) =>
  n
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("");
function useSaved(key, initial, prepare = (value) => value) {
  const [v, set] = useState(() => {
    try {
      return prepare(JSON.parse(localStorage.getItem(key)) ?? initial);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      console.warn("Browser storage is full; new changes remain in memory.");
    }
  }, [v]);
  return [v, set];
}
async function api(path, body, method = body ? "POST" : "GET") {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || "Something went wrong");
  return d;
}
const IconButton = ({ icon: I, title, onClick, active = false, ...props }) => (
  <button
    className={"icon-button " + (active ? "active" : "")}
    title={title}
    aria-label={title}
    onClick={onClick}
    {...props}
  >
    <I size={18} />
  </button>
);
const Avatar = ({ name, color, small = false }) => (
  <span
    className={"avatar " + (small ? "small" : "")}
    style={{ background: color || "#dce1e9" }}
  >
    {initials(name || "?")}
  </span>
);
function FolderRow({ children, favourite, onAdd, favouriteLabel, ...props }) {
  return (
    <div className="folder-row">
      <button {...props} className={`folder-link ${props.className || ""}`}>
        {children}
      </button>
      {!favourite && (
        <button
          className="folder-add-favourite"
          title={`Add ${favouriteLabel} to favourites`}
          aria-label={`Add ${favouriteLabel} to favourites`}
          onClick={onAdd}
        >
          <Plus size={14} />
        </button>
      )}
    </div>
  );
}
export default function App() {
  const [mails, setMails] = useSaved("mymail-messages", initialMail, (values) =>
      removeDemoRecords("messages", values),
    ),
    [contacts, setContacts] = useSaved(
      "mymail-contacts",
      initialContacts,
      (values) => removeDemoRecords("contacts", values),
    ),
    [events, setEvents] = useSaved("mymail-events", initialEvents, (values) =>
      removeDemoRecords("events", values),
    );
  const [preferredColumns, setPreferredColumns] = useSaved(
    "mymail-column-widths",
    DEFAULT_COLUMNS,
  );
  const [collapsedColumns, setCollapsedColumns] = useSaved(
    "mymail-collapsed-columns",
    {},
  );
  const toggleColumn = (column) =>
    setCollapsedColumns((previous) => ({
      ...previous,
      [column]: !previous?.[column],
    }));
  const [signatures, setSignatures] = useSaved("mymail-signatures-v1", {});
  const [favourites, setFavourites] = useSaved(
    "mymail-favourite-folders",
    [],
    (value) =>
      Array.isArray(value)
        ? value.filter(
            (item) =>
              item &&
              typeof item.account === "string" &&
              item.account !== "all" &&
              typeof item.folder === "string",
          )
        : [],
  );
  const [messageDensity, setMessageDensity] = useSaved(
    "mymail-message-density",
    "comfortable",
    (value) => (value === "compact" ? "compact" : "comfortable"),
  );
  const densityChanged = useRef(false);
  useEffect(() => {
    const desktop = window.mymailDesktop;
    if (!desktop?.getPreferences) return;
    desktop
      .getPreferences()
      .then((saved) => {
        if (densityChanged.current) return;
        if (["comfortable", "compact"].includes(saved.messageDensity)) {
          setMessageDensity(saved.messageDensity);
        } else {
          // Migrate the existing browser preference on the first desktop launch.
          return desktop.setPreferences({ messageDensity });
        }
      })
      .catch((error) =>
        console.warn("Could not restore message spacing", error),
      );
  }, []);
  const changeMessageDensity = (density) => {
    densityChanged.current = true;
    setMessageDensity(density);
    window.mymailDesktop
      ?.setPreferences({ messageDensity: density })
      .catch((error) =>
        notify("Could not save message spacing: " + error.message),
      );
  };
  const [labels, setLabels] = useSaved("mymail-labels-v1", [
    { name: "Work", color: "#8895a7" },
    { name: "Personal", color: "#c8a8ce" },
    { name: "Design", color: "#b3b6d6" },
    { name: "Travel", color: "#d9b17d" },
  ]);
  const labelStyle = (name) => {
    const color = labels.find((item) => item.name === name)?.color || "#8895a7";
    return {
      backgroundColor: `${color}26`,
      color: "var(--ink)",
      border: `1px solid ${color}`,
      "--label-color": color,
    };
  };
  const saveLabel = (previousName, next) => {
    setLabels((previous) =>
      previousName === null
        ? [...previous, next]
        : previous.map((item) => (item.name === previousName ? next : item)),
    );
    if (previousName !== null && previousName !== next.name) {
      setMails((previous) =>
        previous.map((message) =>
          message.tag === previousName
            ? { ...message, tag: next.name }
            : message,
        ),
      );
      setLabel((previous) =>
        previous === previousName ? next.name : previous,
      );
    }
  };
  const deleteLabel = (name) => {
    setLabels((previous) => previous.filter((item) => item.name !== name));
    setMails((previous) =>
      previous.map((message) =>
        message.tag === name ? { ...message, tag: "" } : message,
      ),
    );
    setLabel((previous) => (previous === name ? "" : previous));
  };
  const [defaultAccount, setDefaultAccount] = useSaved(
    "mymail-default-account",
    "",
    (value) => (typeof value === "string" && value !== "all" ? value : ""),
  );
  const [settingsTab, setSettingsTab] = useState("accounts");
  const [checkInterval, setCheckInterval] = useSaved(
    "mymail-mail-check-mode",
    -1,
    (value) => ([-1, 0, 1, 2, 5, 10, 15, 30, 60].includes(value) ? value : -1),
  );
  const [checkOnOpen, setCheckOnOpen] = useSaved(
    "mymail-check-on-open",
    true,
    (value) => value !== false,
  );
  const [desktopPreferences, setDesktopPreferences] = useState(null);
  const [downloadImagesAutomatically, setDownloadImagesAutomatically] =
    useSaved(
      "mymail-download-images-automatically",
      true,
      (value) => value !== false,
    );
  const [savingPreferences, setSavingPreferences] = useState(false);
  const syncInProgress = useRef(false);
  const pendingMail = useRef(new Set());
  const mailWriteVersion = useRef(0);
  const pendingMailWrites = useRef(0);
  const writtenAccounts = useRef(new Set());
  const syncCallback = useRef(null);
  const [labelMessageId, setLabelMessageId] = useState(null);
  const openLabels = (id) => {
    setLabelMessageId(id);
    setModal("label");
  };
  const [signatureAccount, setSignatureAccount] = useState("");
  const [viewport, setViewport] = useState(window.innerWidth);
  const [collapsedAccounts, setCollapsedAccounts] = useSaved(
    "mymail-collapsed-accounts",
    {},
  );
  const [resizing, setResizing] = useState(false);
  const resizeColumn = (column, width) =>
    setPreferredColumns((previous) => ({ ...previous, [column]: width }));
  useEffect(() => {
    const measure = () => setViewport(window.innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const [view, setView] = useState("mail"),
    [folder, setFolder] = useState("Inbox"),
    [account, setAccount] = useState(defaultAccount || "local"),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("All messages"),
    [selected, setSelected] = useState(null),
    [checked, setChecked] = useState([]),
    [compose, setComposeState] = useState(null),
    [modal, setModal] = useState(null),
    [toast, setToast] = useState(""),
    [busy, setBusy] = useState(false),
    [loadingOlder, setLoadingOlder] = useState(false),
    [submittingModal, setSubmittingModal] = useState(false),
    [live, setLive] = useState([]),
    [right, setRight] = useSaved(
      "mymail-side-panel-open",
      localStorage.getItem("mymail-agenda-open") === "true" || localStorage.getItem("mymail-todo-open") === "true",
      (value) => value === true,
    ),
    [month, setMonth] = useState(() => new Date()),
    [sort, setSort] = useState(false),
    [mobileReader, setMobileReader] = useState(false),
    [mobileSidebar, setMobileSidebar] = useState(false),
    [editing, setEditing] = useState(null),
    [eventDate, setEventDate] = useState(""),
    [eventTime, setEventTime] = useState("09:00"),
    [eventSelection, setEventSelection] = useState(null),
    [label, setLabel] = useState(""),
    [dark, setDark] = useSaved("mymail-dark", false);
  const [agendaWidth, setAgendaWidth] = useSaved(
    "mymail-agenda-width",
    DEFAULT_AGENDA_WIDTH,
  );
  const [todos, setTodos] = useSaved("mymail-todos-v1", [], (value) =>
    Array.isArray(value) ? value.filter(task => task && typeof task.id === "string" && typeof task.title === "string") : [],
  );
  const [sidebarMode, setSidebarMode] = useSaved(
    "mymail-side-panel-mode",
    localStorage.getItem("mymail-todo-open") === "true" ? "todo" : "agenda",
    value => value === "todo" ? "todo" : "agenda",
  );
  const [todoWidth, setTodoWidth] = useSaved("mymail-todo-width", DEFAULT_AGENDA_WIDTH);
  const showingTodos = view !== "mail" || sidebarMode === "todo";
  const sidebarSwitch = view === "mail"
    ? <SidebarSwitch mode={sidebarMode} onChange={setSidebarMode} />
    : null;
  const [calendarView, setCalendarView] = useSaved(
    "mymail-calendar-view", "month",
    value => ["day", "week", "month"].includes(value) ? value : "month",
  );
  const [holidayRegion, setHolidayRegion] = useSaved("mymail-holiday-region", "england-and-wales",
    value => Object.hasOwn(HOLIDAY_REGIONS, value) ? value : "england-and-wales");
  const openCalendarDay = date => { setMonth(date); setCalendarView("day"); };
  const createCalendarEvent = (date, time = "09:00", selection = null) => {
    setEditing(null);
    setEventDate(date);
    setEventTime(time);
    setEventSelection(selection);
    setModal("event");
  };
  const [agendaRange, setAgendaRange] = useSaved(
    "mymail-agenda-range",
    "day",
    (value) => (["day", "week", "month"].includes(value) ? value : "day"),
  );
  const sidebarCollapsed = viewport > 760 && collapsedColumns?.sidebar === true;
  const messagesCollapsed =
    viewport > 760 && collapsedColumns?.messages === true;
  const agendaSize = agendaSizing(showingTodos ? todoWidth : agendaWidth, viewport, {
    sidebar: sidebarCollapsed,
    messages: messagesCollapsed,
  });
  const layoutViewport =
    viewport -
    (view === "mail" && right && viewport > 960 ? agendaSize.width : 0);
  const columns = columnLayout(preferredColumns, layoutViewport, {
    sidebar: sidebarCollapsed,
    messages: view === "mail" && messagesCollapsed,
  });
  const sidebarLimits = columnLimits("sidebar", columns, layoutViewport);
  const messageLimits = columnLimits("messages", columns, layoutViewport);
  const resolvedDefaultAccount =
    live.find((a) => a.id === defaultAccount)?.id || live[0]?.id || "local";
  useEffect(() => {
    setAccount((previous) =>
      live.some((a) => a.id === previous) ? previous : resolvedDefaultAccount,
    );
  }, [live, resolvedDefaultAccount]);
  const current = mails.find((m) => m.id === selected);
  function setCompose(input) {
    setComposeState((previous) => {
      const next = typeof input === "function" ? input(previous) : input;
      if (!next) return null;
      const sender =
        live.find((a) => a.id === next.account) ||
        live.find((a) => a.id === (current?.account || account)) ||
        live.find((a) => a.id === resolvedDefaultAccount) ||
        live[0];
      const accountId = next.account || sender?.id;
      let html = next.html;
      if (html === undefined) {
        html = withSignature(
          next.forwardedHtml ? "" : textToHtml(next.body || ""),
          signatures[sender?.email.toLowerCase()] || "",
        );
        if (next.forwardedHtml)
          html +=
            "<br><blockquote>" +
            cleanEditorHtml(next.forwardedHtml) +
            "</blockquote>";
      } else if (previous && next.account !== previous.account) {
        const target = live.find((a) => a.id === next.account);
        html = withSignature(
          html,
          signatures[target?.email.toLowerCase()] || "",
        );
      }
      return { ...next, account: accountId, html, body: htmlToText(html) };
    });
  }
  const profileEmail = live.find((a) => a.id === resolvedDefaultAccount)?.email || "";
  const profileName = profileEmail.split("@")[0] || "My Mail";
  const profileLetters = initials(
    profileName.replace(/[._-]/g, " "),
  ).toUpperCase();
  const today = new Date();
  const todayLabel = today.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const notify = (t) => {
    setToast(t);
    setTimeout(() => setToast(""), 4000);
  };
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    api("accounts")
      .then((accounts) => {
        setLive(accounts);
        if (checkOnOpen && accounts.length) sync({ quiet: true });
      })
      .catch(() => {});
    if (location.search.includes("connected")) {
      notify("Google connected. Syncing your workspace…");
      history.replaceState({}, "", location.pathname);
      sync();
    }
    if (location.search.includes("error"))
      notify("Google connection failed. Check server configuration.");
  }, []);
  useEffect(() => {
    if (modal === "settings" && window.mymailDesktop?.getPreferences)
      window.mymailDesktop
        .getPreferences()
        .then(setDesktopPreferences)
        .catch((e) => notify(e.message));
  }, [modal]);
  syncCallback.current = sync;
  const liveAccountIds = live
    .map((a) => a.id)
    .sort()
    .join(",");
  useEffect(() => {
    if (checkInterval !== -1 || !liveAccountIds) return;
    const stream = new EventSource("/api/mail/stream");
    const changed = new Set();
    let timer;
    stream.onmessage = (event) => {
      try {
        const { accountId } = JSON.parse(event.data);
        if (!live.some((a) => a.id === accountId)) return;
        changed.add(accountId);
        clearTimeout(timer);
        timer = setTimeout(() => {
          for (const id of changed)
            syncCallback.current({ quiet: true, accountId: id });
          changed.clear();
        }, 300);
      } catch {
        /* Ignore malformed stream data. */
      }
    };
    return () => {
      clearTimeout(timer);
      pendingMail.current.clear();
      stream.close();
    };
  }, [checkInterval, liveAccountIds]);
  useEffect(() => {
    if (checkInterval <= 0 || !live.length) return;
    const timer = setInterval(
      () => syncCallback.current({ quiet: true }),
      checkInterval * 60000,
    );
    return () => clearInterval(timer);
  }, [checkInterval, live.length]);
  async function saveDesktopPreference(patch) {
    setSavingPreferences(true);
    try {
      setDesktopPreferences(await window.mymailDesktop.setPreferences(patch));
    } catch (error) {
      notify(error.message);
    } finally {
      setSavingPreferences(false);
    }
  }
  useEffect(() => {
    const fn = (e) => {
      if (
        /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
        e.target.isContentEditable ||
        e.isComposing ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.key === "c")
        setCompose({ to: "", subject: "", body: "", attachments: [] });
      if (e.key === "/") {
        e.preventDefault();
        document.querySelector(".search input")?.focus();
      }
    };
    window.addEventListener("keydown", fn);
    const off = window.mymailDesktop?.onCompose(() =>
      setCompose({ to: "", subject: "", body: "", attachments: [] }),
    );
    return () => {
      window.removeEventListener("keydown", fn);
      off?.();
    };
  }, [live, account, selected, signatures]);
  async function sync({ quiet = false, accountId, older = false } = {}) {
    if (syncInProgress.current) {
      if (accountId) pendingMail.current.add(accountId);
      return;
    }
    syncInProgress.current = true;
    const writeVersion = mailWriteVersion.current;
    setBusy(true);
    try {
      const data = await api(
        accountId
          ? `sync?mailOnly=1&accountId=${encodeURIComponent(accountId)}&folder=${encodeURIComponent(folder)}${older ? "&older=1" : ""}`
          : `sync?folder=${encodeURIComponent(folder)}`,
      );
      setLive((previous) =>
        accountId
          ? previous.map(
              (a) => data.accounts.find((next) => next.id === a.id) || a,
            )
          : data.accounts,
      );
      const updatedAccounts = data.synced || {
        mail: data.accounts.map((a) => a.id),
        contacts: data.accounts.map((a) => a.id),
        calendar: data.accounts.map((a) => a.id),
      };
      // A response started before a move can still contain the old inbox row.
      // The final write schedules a fresh fetch after all pending actions finish.
      if (
        !pendingMailWrites.current &&
        writeVersion === mailWriteVersion.current
      )
        setMails((prev) => [
          ...retainUnsynced(prev, updatedAccounts.mail),
          ...data.messages.map((m) => {
            const old = prev.find(
              (x) => x.id === m.id && x.account === m.account,
            );
            return {
              ...m,
              tag: old?.tag || "",
              snoozed: old?.snoozed || false,
              flagged: old?.flagged || false,
              important: old?.important || false,
            };
          }),
        ]);
      if (data.contacts)
        setContacts((prev) => [
          ...retainUnsynced(prev, updatedAccounts.contacts),
          ...data.contacts,
        ]);
      if (data.events)
        setEvents((prev) => [...retainUnsynced(prev, updatedAccounts.calendar), ...data.events]);
      if (!quiet)
        notify(
          data.errors?.length
            ? data.errors.map((error) => `${error.email}: ${error.message}`).join(" · ")
            : data.accounts.length
            ? "Mail, calendar and contacts are up to date"
            : "Connect an account in Settings to sync your mail.",
        );
    } catch (e) {
      if (!quiet) notify(e.message);
    } finally {
      syncInProgress.current = false;
      setBusy(false);
      const next = pendingMail.current.values().next().value;
      if (next) {
        pendingMail.current.delete(next);
        queueMicrotask(() =>
          syncCallback.current({ quiet: true, accountId: next }),
        );
      }
    }
  }
  async function update(ids, patch) {
    const targets = mails.filter((m) => ids.includes(m.id));
    const moved = (m) => ({
      ...m,
      ...patch,
      ...(patch.folder && m.folders
        ? {
            folders:
              patch.folder === "Trash"
                ? ["Trash"]
                : [
                    ...m.folders.filter(
                      (f) => f !== m.folder && f !== "Inbox" && f !== "Trash",
                    ),
                    patch.folder,
                  ],
          }
        : {}),
    });
    mailWriteVersion.current++;
    pendingMailWrites.current++;
    setMails((prev) => prev.map((m) => (ids.includes(m.id) ? moved(m) : m)));
    setChecked([]);
    let succeeded = false;
    try {
      for (const m of targets) {
        if (!m.live || Object.keys(patch).every((key) => ["flagged", "important"].includes(key))) {
          succeeded = true;
          continue;
        }
        writtenAccounts.current.add(m.account);
        try {
          await api("messages/action", {
            id: m.id,
            accountId: m.account,
            folder: m.folder,
            patch,
          });
          succeeded = true;
        } catch (e) {
          // Restore only fields this action changed, preserving unrelated edits.
          const applied = moved(m);
          const keys = [
            ...Object.keys(patch),
            ...(patch.folder && m.folders ? ["folders"] : []),
          ];
          setMails((prev) =>
            prev.map((current) => {
              if (current.id !== m.id || current.account !== m.account)
                return current;
              const restored = { ...current };
              for (const key of keys) {
                if (
                  JSON.stringify(current[key]) === JSON.stringify(applied[key])
                )
                  restored[key] = m[key];
              }
              return restored;
            }),
          );
          notify(e.message);
        }
      }
      if (patch.folder && succeeded) notify("Moved to " + patch.folder);
    } finally {
      mailWriteVersion.current++;
      pendingMailWrites.current--;
      if (!pendingMailWrites.current) {
        const accounts = [...writtenAccounts.current];
        writtenAccounts.current.clear();
        for (const accountId of accounts)
          syncCallback.current({ quiet: true, accountId });
      }
    }
  }
  const openMessage = (m) => {
    setSelected(m.id);
    setMobileReader(true);
    if (m.unread) update([m.id], { unread: false });
    if (m.folder === "Drafts")
      setCompose({
        to: m.to || "",
        subject: m.subject,
        body: m.body,
        html: m.html,
        attachments: m.attachments || [],
        account: m.account === "local" ? undefined : m.account,
        cc: m.cc || "",
        bcc: m.bcc || "",
        draftId: m.id,
      });
  };
  const visible = mails.filter(
    (m) =>
      m.account === account &&
      (folder === "Starred"
        ? m.starred && m.folder !== "Trash"
        : folder === "Snoozed"
          ? m.snoozed
          : (m.folder === folder || m.folders?.includes(folder)) &&
            (folder !== "Inbox" || !m.snoozed)) &&
      (!label || m.tag === label) &&
      (filter !== "Unread" || m.unread) &&
      (filter !== "With attachments" || m.attachments?.length) &&
      (filter !== "Flagged" || m.flagged) &&
      (filter !== "Important" || m.important) &&
      [m.name, m.email, m.subject, m.body]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  if (sort) visible.reverse();
  visible.sort((a, b) => Number(!!b.important) - Number(!!a.important));
  useEffect(() => {
    if (!visible.some((m) => m.id === selected))
      setSelected(visible[0]?.id || null);
  }, [folder, account, query, filter, label, mails]);
  const goFolder = (f) => {
    setMobileReader(false);
    setMobileSidebar(false);
    setView("mail");
    setFolder(f);
    setLabel("");
    setChecked([]);
  };
  useEffect(() => setChecked([]), [folder, account, query, filter, label]);
  useEffect(() => {
    if (live.find((a) => a.id === account)?.type === "google")
      syncCallback.current({ quiet: true, accountId: account });
  }, [folder, account, liveAccountIds]);
  function saveDraft() {
    if (compose.to || compose.subject || compose.body) {
      const sender = live.find(
        (a) => a.id === (compose.account || live[0]?.id),
      );
      setMails((p) => [
        {
          id: compose.draftId || crypto.randomUUID(),
          name: "Me",
          email: sender?.email || "",
          to: compose.to,
          subject: compose.subject || "(No subject)",
          body: compose.body,
          html: cleanEditorHtml(compose.html),
          preview: compose.body,
          attachments: compose.attachments,
          cc: compose.cc || "",
          bcc: compose.bcc || "",
          time: "Now",
          folder: "Drafts",
          account: sender?.id || "local",
          color: "#dce1e9",
        },
        ...p.filter((m) => m.id !== compose.draftId),
      ]);
      notify("Draft saved on this device");
    }
    setCompose(null);
  }
  async function sendMessage(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const a = live.find((a) => a.id === (compose.account || live[0]?.id));
      if (!a)
        throw new Error(
          "Connect an email account before sending. You can save this message as a draft.",
        );
      if (!htmlToText(compose.html))
        throw new Error("Write a message before sending.");
      await api("send", { ...compose, accountId: a.id });
      setMails((p) => [
        {
          id: crypto.randomUUID(),
          name: "Me",
          email: a.email,
          to: compose.to,
          subject: compose.subject,
          preview: compose.body,
          body: compose.body,
          html: cleanEditorHtml(compose.html),
          time: "Now",
          folder: "Sent",
          account: a.id,
          color: "#dce1e9",
        },
        ...p.filter((m) => m.id !== compose.draftId),
      ]);
      setCompose(null);
      notify("Message sent");
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function submitModal(e) {
    e.preventDefault();
    if (submittingModal) return;
    const data = Object.fromEntries(new FormData(e.target));
    setSubmittingModal(true);
    try {
      if (modal === "imap") {
        const a = await api("accounts/imap", data);
        setLive((p) => [...p, a]);
        notify("Account connected");
        setModal(null);
        await sync();
        return;
      }
      if (modal === "event") {
        data.reminders = JSON.parse(data.reminders);
        if (data.allDay === "true") {
          if (data.lastDate < data.date)
            throw new Error("Last day must be on or after the start date");
          data.time = "All day";
          data.duration = 1440;
        } else {
          data.duration = durationFromEnd(data);
        }
        delete data.endTime;
        delete data.endDate;
        const google = editing?.live
          ? live.find((a) => a.id === editing.account)
          : !editing
            ? live.find((a) => a.type === "google")
            : null;
        if (editing?.live && !google)
          throw new Error(
            "Reconnect this Google account before editing its event",
          );
        const item = google
          ? await api(
              "events" + (editing ? "/" + encodeURIComponent(editing.id) : ""),
              { ...data, accountId: google.id },
              editing ? "PATCH" : "POST",
            )
          : {
              ...editing,
              ...data,
              startAt: undefined,
              lastDate: data.allDay === "true" ? data.lastDate : undefined,
              id: editing?.id || crypto.randomUUID(),
              color: editing?.color || "green",
            };
        setEvents((p) => [...p.filter((x) => x.id !== item.id), item]);
        notify(
          google
            ? "Event synced to Google Calendar"
            : "Event saved on this device",
        );
      }
      if (modal === "contact") {
        const google = editing?.live
          ? live.find((a) => a.id === editing.account)
          : !editing
            ? live.find((a) => a.type === "google")
            : null;
        const item = google
          ? await api(
              "contacts" +
                (editing ? "/" + encodeURIComponent(editing.id) : ""),
              { ...data, accountId: google.id },
              editing ? "PATCH" : "POST",
            )
          : {
              ...data,
              id: editing?.id || crypto.randomUUID(),
              color: editing?.color || "#dce1e9",
            };
        setContacts((p) => [...p.filter((x) => x.id !== item.id), item]);
        notify(
          google
            ? "Contact synced to Google Contacts"
            : "Contact saved on this device",
        );
      }
      setModal(null);
      setEditing(null);
    } catch (e) {
      notify(e.message);
    } finally {
      setSubmittingModal(false);
    }
  }
  function editEvent(item) {
    setEventSelection(null);
    setEditing(item);
    setModal("event");
  }
  const nav = [
    ["Inbox", Inbox],
    ["Starred", Star],
    ["Snoozed", Clock],
    ["Sent", Send],
    ["Drafts", FileText],
    ["Archive", Archive],
    ["Trash", Trash2],
  ];
  const accountFolders = (id) =>
    [
      ...new Set([
        ...nav.map(([name]) => name),
        ...(live.find((a) => a.id === id)?.folders || []),
        ...mails
          .filter((m) => m.account === id)
          .flatMap((m) => [m.folder, ...(m.folders || [])]),
      ]),
    ].filter(Boolean);
  const folderChoices = [
    ...live.flatMap((a) =>
      accountFolders(a.id).map((name) => ({
        account: a.id,
        folder: name,
        email: a.email,
      })),
    ),
  ];
  const isFavourite = (item) =>
    favourites.some(
      (f) => f.account === item.account && f.folder === item.folder,
    );
  const unreadFolderCount = (accountId, name) =>
    mails.filter(
      (m) =>
        m.account === accountId &&
        m.unread &&
        (name === "Starred"
          ? m.starred && m.folder !== "Trash"
          : name === "Snoozed"
            ? m.snoozed
            : (m.folder === name || m.folders?.includes(name)) &&
              (name !== "Inbox" || !m.snoozed)),
    ).length;
  const toggleFavourite = (item) =>
    setFavourites((previous) =>
      previous.some(
        (f) => f.account === item.account && f.folder === item.folder,
      )
        ? previous.filter(
            (f) => f.account !== item.account || f.folder !== item.folder,
          )
        : [...previous, { account: item.account, folder: item.folder }],
    );
  useEffect(() => {
    const fn = (e) => {
      if (e.key === "Escape") {
        if (compose) saveDraft();
        setModal(null);
        setEditing(null);
        return;
      }
      if (
        e.key === "r" &&
        !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) &&
        !e.target.isContentEditable &&
        !e.isComposing &&
        !e.defaultPrevented &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        current &&
        view === "mail"
      )
        setCompose({
          to: current.email,
          subject: "Re: " + current.subject.replace(/^Re: /, ""),
          body: "",
          attachments: [],
        });
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [current, view, compose]);
  return (
    <div
      className={
        "app " +
        (mobileSidebar ? "nav-open " : "") +
        (resizing ? "is-resizing" : "")
      }
      data-message-density={messageDensity}
      style={{
        "--folder-column-width": `${columns.sidebar}px`,
        "--message-column-width": `${columns.messages}px`,
        "--agenda-width": `${agendaSize.width}px`,
      }}
    >
      <header className="topbar">
        <button
          className="mobile-menu"
          aria-label="Toggle folders"
          onClick={() => setMobileSidebar(!mobileSidebar)}
        >
          <Menu size={20} />
        </button>
        <div className="breadcrumb">
          My workspace <ChevronRight size={14} />{" "}
          <span>
            {view === "mail"
              ? "Mail"
              : view === "calendar"
                ? "Calendar"
                : "Contacts"}
          </span>
        </div>
        <div className="search">
          <Search size={17} />
          <input
            aria-label="Search"
            placeholder={
              view === "mail" ? "Search your mail…" : `Search ${view}…`
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>/</kbd>
        </div>
        <div className="top-actions">
          <span className="local-date">{todayLabel}</span>
          <IconButton
            icon={PanelRight}
            title="Toggle side panel"
            active={right}
            aria-expanded={right}
            aria-controls={showingTodos ? "todo-sidebar" : "day-agenda"}
            onClick={() => setRight(!right)}
          />
          <IconButton
            icon={dark ? Moon : Sun}
            title={dark ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setDark(!dark)}
          />
          <button className="top-avatar" onClick={() => setModal("settings")}>
            {profileLetters}
          </button>
        </div>
      </header>
      <div className="app-body">
        <nav className="rail">
          <button
            className="brand"
            title="MyMail"
            onClick={() => setView("mail")}
          >
            <Mail size={26} />
          </button>
          <div className="rail-main">
            {[
              [Mail, "mail", "Mail"],
              [CalendarDays, "calendar", "Calendar"],
              [Users, "contacts", "Contacts"],
            ].map(([I, v, t]) => (
              <button
                title={t}
                aria-label={t}
                key={v}
                className={view === v ? "selected" : ""}
                onClick={() => {
                  setView(v);
                  setQuery("");
                }}
              >
                <I size={21} />
                {v === "mail" && <span className="rail-dot" />}
              </button>
            ))}
          </div>
          <div className="rail-bottom">
            <button title="Help and shortcuts" onClick={() => setModal("help")}>
              <HelpCircle size={20} />
            </button>
            <button title="Settings" onClick={() => setModal("settings")}>
              <Settings size={21} />
            </button>
            <button className="profile" onClick={() => setModal("settings")}>
              {profileLetters}
            </button>
          </div>
        </nav>
        <div
          className={
            "sidebar-shell" + (sidebarCollapsed ? " column-collapsed" : "")
          }
        >
          <IconButton
            icon={sidebarCollapsed ? PanelLeftOpen : PanelLeftClose}
            title={sidebarCollapsed ? "Expand mailboxes" : "Collapse mailboxes"}
            className="icon-button column-toggle sidebar-toggle"
            aria-expanded={!sidebarCollapsed}
            aria-controls="folder-sidebar"
            onClick={() => toggleColumn("sidebar")}
          />
          {sidebarCollapsed && (
            <span className="collapsed-column-label" aria-hidden="true">
              Mailboxes
            </span>
          )}
          <aside
            className="sidebar"
            id="folder-sidebar"
            hidden={sidebarCollapsed}
          >
            <div className="wordmark">
              MyMail<span>workspace</span>
            </div>
            <button className="workspace" onClick={() => setModal("settings")}>
              <span className="workspace-icon">{profileLetters}</span>
              <span>
                {profileEmail || "My mail"}
                <small>
                  {live.length
                    ? `${live.length} connected account${live.length === 1 ? "" : "s"}`
                    : "Connect your email account"}
                </small>
              </span>
              <ChevronDown size={15} />
            </button>
            <button
              className="compose-button"
              onClick={() =>
                view === "mail"
                  ? setCompose({
                      to: "",
                      subject: "",
                      body: "",
                      attachments: [],
                    })
                  : view === "calendar"
                    ? createCalendarEvent(dateKey(month))
                    : setModal("contact")
              }
            >
              <Plus size={19} />
              {view === "mail"
                ? "Compose email"
                : view === "calendar"
                  ? "Create event"
                  : "New contact"}
              <kbd>{view === "mail" ? "C" : "+"}</kbd>
            </button>
            {view === "mail" ? (
              <>
                <section className="favourites" aria-label="Favourite folders">
                  <div className="section-label">FAVOURITES</div>
                  <div className="folder-nav favourite-folders">
                    {favourites.map((f) => {
                      const choice = folderChoices.find(
                        (item) =>
                          item.account === f.account &&
                          item.folder === f.folder,
                      );
                      if (!choice) return null;
                      const count = unreadFolderCount(f.account, f.folder);
                      const I =
                        nav.find(([name]) => name === f.folder)?.[1] || Folder;
                      const active =
                        account === f.account && folder === f.folder && !label;
                      return (
                        <div
                          className={
                            "favourite-row" + (active ? " selected" : "")
                          }
                          key={JSON.stringify([f.account, f.folder])}
                        >
                          <button
                            className="favourite-link"
                            title={`${f.folder} — ${choice.email}`}
                            aria-current={active ? "page" : undefined}
                            onClick={() => {
                              setAccount(f.account);
                              goFolder(f.folder);
                            }}
                          >
                            <I size={16} />
                            <span>
                              {choice.email}
                              <small>{f.folder}</small>
                            </span>
                            {count > 0 && (
                              <b aria-label={`${count} unread emails`}>{count}</b>
                            )}
                          </button>
                          <button
                            className="favourite-remove"
                            title={`Remove ${f.folder} from favourites`}
                            aria-label={`Remove ${f.folder} (${choice.email}) from favourites`}
                            onClick={() => toggleFavourite(f)}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {!folderChoices.some(isFavourite) && (
                    <p className="favourites-empty">
                      Hover over a folder and click + to add it here.
                    </p>
                  )}
                </section>
                <div className="section-label">
                  ACCOUNTS{" "}
                  <button
                    title="Add account"
                    onClick={() => setModal("settings")}
                  >
                    <Plus size={15} />
                  </button>
                </div>
                <div className="accounts">
                  {[
                    ...live.map((a) => ({
                      ...a,
                      name: a.email,
                      color: "#7a87d1",
                    })),
                  ].map((a) => {
                    const expanded = !collapsedAccounts[a.id];
                    const folders = accountFolders(a.id);
                    return (
                      <div className="account-group" key={a.id}>
                        <button
                          className={
                            "account-heading " +
                            (account === a.id ? "chosen" : "")
                          }
                          aria-expanded={expanded}
                          aria-controls={`account-folders-${a.id}`}
                          onClick={() =>
                            setCollapsedAccounts((previous) => ({
                              ...previous,
                              [a.id]: expanded,
                            }))
                          }
                        >
                          <span
                            className="account-dot"
                            style={{ background: a.color }}
                          />
                          <span>
                            {a.name}
                            {a.name !== a.email && <small>{a.email}</small>}
                          </span>
                          {expanded ? (
                            <ChevronDown size={14} />
                          ) : (
                            <ChevronRight size={14} />
                          )}
                        </button>
                        <div
                          className="folder-nav account-folders"
                          id={`account-folders-${a.id}`}
                          hidden={!expanded}
                        >
                          {folders.map((name) => {
                            const I =
                              nav.find(([f]) => f === name)?.[1] || Folder;
                            const count = unreadFolderCount(a.id, name);
                            return (
                              <FolderRow
                                key={name}
                                favourite={isFavourite({
                                  account: a.id,
                                  folder: name,
                                })}
                                favouriteLabel={`${name} (${a.email})`}
                                onAdd={() =>
                                  toggleFavourite({
                                    account: a.id,
                                    folder: name,
                                  })
                                }
                                title={name}
                                className={
                                  account === a.id && folder === name && !label
                                    ? "selected"
                                    : ""
                                }
                                aria-current={
                                  account === a.id && folder === name && !label
                                    ? "page"
                                    : undefined
                                }
                                onClick={() => {
                                  setAccount(a.id);
                                  goFolder(name);
                                }}
                              >
                                <I size={16} />
                                <span>{name}</span>
                                {count > 0 && <b>{count}</b>}
                              </FolderRow>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="section-label">
                  LABELS{" "}
                  <button
                    title="Manage labels"
                    aria-label="Manage labels"
                    onClick={() => openLabels(null)}
                  >
                    <Plus size={15} />
                  </button>
                </div>
                <div className="labels">
                  {labels.map(({ name: t, color }) => (
                    <button
                      key={t}
                      className={label === t ? "chosen" : ""}
                      onClick={() => {
                        setLabel(label === t ? "" : t);
                        setFolder("Inbox");
                      }}
                    >
                      <span
                        style={{
                          background: color,
                        }}
                      />
                      {t}
                    </button>
                  ))}
                </div>
              </>
            ) : view === "calendar" ? (
              <>
                <div className="section-label">MY CALENDARS</div>
                {["My calendar"].map((x, i) => (
                  <div className="calendar-label" key={x}>
                    <span className={"calendar-check c" + i}>
                      <Check size={12} />
                    </span>
                    {x}
                  </div>
                ))}
                <div className="sync-note">
                  <CalendarDays size={22} />
                  <h4>Your day, in harmony.</h4>
                  <p>
                    Make room for the things that matter. Your calendar lives
                    right here.
                  </p>
                  <button onClick={() => setModal("settings")}>
                    Manage Google sync <ExternalLink size={13} />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="section-label">YOUR PEOPLE</div>
                <button className="contact-nav">
                  <Users size={18} /> All contacts{" "}
                  <span>{contacts.length}</span>
                </button>
                <div className="sync-note">
                  <Users size={22} />
                  <h4>Good work starts with people.</h4>
                  <p>Keep your connections close with Google Contacts sync.</p>
                  <button onClick={() => setModal("settings")}>
                    Manage Google sync <ExternalLink size={13} />
                  </button>
                </div>
              </>
            )}
            <div className="sidebar-bottom">
              <span className="green-dot" />{" "}
              {live.length ? "Connected workspace" : "No accounts connected"}
              <button title="Sync workspace" onClick={sync}>
                <RefreshCw size={13} className={busy ? "spin" : ""} />
              </button>
            </div>
          </aside>
          {!sidebarCollapsed && (
            <ColumnResizer
              label="Resize folder sidebar"
              controls="folder-sidebar"
              value={columns.sidebar}
              {...sidebarLimits}
              onChange={(width) => resizeColumn("sidebar", width)}
              onResizing={setResizing}
              onReset={() => resizeColumn("sidebar", DEFAULT_COLUMNS.sidebar)}
            />
          )}
        </div>
        <main>
          {view === "mail" ? (
            <div
              className={
                "mail-workspace " + (mobileReader ? "show-reader" : "")
              }
            >
              <section
                className={
                  "message-list" +
                  (messagesCollapsed ? " column-collapsed" : "")
                }
                id="message-list"
              >
                <IconButton
                  icon={messagesCollapsed ? PanelLeftOpen : PanelLeftClose}
                  title={
                    messagesCollapsed
                      ? "Expand message list"
                      : "Collapse message list"
                  }
                  className="icon-button column-toggle messages-toggle"
                  aria-expanded={!messagesCollapsed}
                  aria-controls="message-list-content"
                  onClick={() => toggleColumn("messages")}
                />
                {messagesCollapsed && (
                  <span className="collapsed-column-label" aria-hidden="true">
                    Messages
                  </span>
                )}
                <div
                  className="message-list-content"
                  id="message-list-content"
                  hidden={messagesCollapsed}
                >
                  <div className="list-heading">
                    <div>
                      <h1>
                        {label || folder}
                      </h1>
                      <span>
                        {visible.length} messages <i>•</i>{" "}
                        {visible.filter((m) => m.unread).length} unread
                      </span>
                    </div>
                    <IconButton
                      icon={MoreHorizontal}
                      title="Inbox options"
                      onClick={() => setModal("inbox")}
                    />
                  </div>
                  <div className="list-controls">
                    <label className="check-wrap">
                      <input
                        aria-label="Select all messages"
                        type="checkbox"
                        checked={
                          !!visible.length && checked.length === visible.length
                        }
                        onChange={(e) =>
                          setChecked(
                            e.target.checked ? visible.map((m) => m.id) : [],
                          )
                        }
                      />
                      <ChevronDown size={12} />
                    </label>
                    <select
                      className="filter-button"
                      aria-label="Filter messages"
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                    >
                      <option>All messages</option>
                      <option>Unread</option>
                      <option>With attachments</option>
                      <option>Flagged</option>
                      <option>Important</option>
                    </select>
                    <div className="grow" />
                    <IconButton
                      icon={RefreshCw}
                      title="Refresh mail"
                      onClick={sync}
                    />
                    <IconButton
                      icon={SlidersHorizontal}
                      title="Reverse message order"
                      active={sort}
                      onClick={() => setSort(!sort)}
                    />
                  </div>
                  {checked.length > 0 && (
                    <div className="bulk">
                      <span>{checked.length} selected</span>
                      <IconButton
                        icon={Archive}
                        title="Archive selected"
                        onClick={() => update(checked, { folder: "Archive" })}
                      />
                      <IconButton
                        icon={Trash2}
                        title="Trash selected"
                        onClick={() => update(checked, { folder: "Trash" })}
                      />
                      <IconButton
                        icon={CheckCheck}
                        title="Mark selected as read"
                        onClick={() => update(checked, { unread: false })}
                      />
                    </div>
                  )}
                  <div className="message-scroll">
                    <div className="day-label">RECENT MESSAGES</div>
                    {visible.map((m) => (
                      <article
                        key={m.id}
                        className={
                          "message-row " +
                          (selected === m.id ? "selected " : "") +
                          (m.unread ? "unread " : "") +
                          (m.important ? "important" : "")
                        }
                        onClick={() => openMessage(m)}
                        tabIndex={0}
                        aria-label={`${m.name}: ${m.subject}`}
                        onKeyDown={(event) => {
                          if (
                            event.target === event.currentTarget &&
                            ["Enter", " "].includes(event.key)
                          ) {
                            event.preventDefault();
                            openMessage(m);
                          }
                        }}
                      >
                        <Avatar
                          name={m.initials || m.name}
                          color={m.color}
                          small
                        />
                        <div className="message-summary">
                          <div className="sender-line">
                            <div className="message-sender">
                              <IconButton
                                icon={Star}
                                title={
                                  m.starred ? "Unstar message" : "Star message"
                                }
                                active={m.starred}
                                aria-pressed={!!m.starred}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  update([m.id], { starred: !m.starred });
                                }}
                              />
                              <strong>{m.name}</strong>
                              {m.flagged && (
                                <Flag
                                  size={13}
                                  className="message-flag"
                                  fill="currentColor"
                                  role="img"
                                  aria-label="Flagged for attention"
                                />
                              )}
                              {m.tag && (
                                <span
                                  className="message-tag-indicator"
                                  style={{
                                    backgroundColor:
                                      labels.find((item) => item.name === m.tag)
                                        ?.color || "#8895a7",
                                  }}
                                  role="img"
                                  aria-label={`Label: ${m.tag}`}
                                  title={`Label: ${m.tag}`}
                                />
                              )}
                            </div>
                            <time>{m.time}</time>
                          </div>
                          <h3>{m.subject}</h3>
                          <p>{messagePreview(m.body || m.preview, m.html)}</p>
                          <div className="message-meta">
                            {m.attachments?.length > 0 && (
                              <span className="attachment-count">
                                <Paperclip size={12} />
                                {m.attachments.length}
                              </span>
                            )}
                            <div className="grow" />
                            {m.unread && <span className="unread-dot" />}
                          </div>
                          <div
                            className="message-quick-actions"
                            role="toolbar"
                            aria-label={`Quick actions for ${m.subject}`}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <IconButton
                              icon={m.unread ? MailOpen : Mail}
                              title={
                                m.unread ? "Mark as read" : "Mark as unread"
                              }
                              onClick={() =>
                                update([m.id], { unread: !m.unread })
                              }
                            />
                            <IconButton
                              icon={Archive}
                              title={
                                m.folder === "Archive" || m.folder === "Trash"
                                  ? "Move to inbox"
                                  : "Archive"
                              }
                              onClick={() =>
                                update([m.id], {
                                  folder:
                                    m.folder === "Archive" ||
                                    m.folder === "Trash"
                                      ? "Inbox"
                                      : "Archive",
                                })
                              }
                            />
                            <IconButton
                              icon={Clock}
                              title={
                                m.snoozed
                                  ? "Unsnooze message"
                                  : "Move to Snoozed"
                              }
                              active={!!m.snoozed}
                              aria-pressed={!!m.snoozed}
                              onClick={() => {
                                update([m.id], { snoozed: !m.snoozed });
                                notify(
                                  m.snoozed
                                    ? "Message unsnoozed"
                                    : "Moved to Snoozed — return it manually when ready",
                                );
                              }}
                            />
                            <IconButton
                              icon={Flag}
                              title={m.flagged ? "Remove flag" : "Flag message"}
                              active={!!m.flagged}
                              aria-pressed={!!m.flagged}
                              onClick={() => update([m.id], { flagged: !m.flagged })}
                            />
                            <IconButton
                              icon={CircleAlert}
                              title={m.important ? "Mark as not important" : "Mark as important"}
                              active={!!m.important}
                              aria-pressed={!!m.important}
                              onClick={() => update([m.id], { important: !m.important })}
                            />
                            <IconButton
                              icon={Tag}
                              title="Label message"
                              active={!!m.tag}
                              onClick={() => openLabels(m.id)}
                            />
                            <IconButton
                              icon={Trash2}
                              title={
                                m.folder === "Trash"
                                  ? "Restore message"
                                  : "Delete message"
                              }
                              onClick={() =>
                                update([m.id], {
                                  folder:
                                    m.folder === "Trash" ? "Inbox" : "Trash",
                                })
                              }
                            />
                          </div>
                        </div>
                        <input
                          className="row-checkbox"
                          aria-label={"Select " + m.subject}
                          type="checkbox"
                          checked={checked.includes(m.id)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            setChecked((p) =>
                              e.target.checked
                                ? [...p, m.id]
                                : p.filter((id) => id !== m.id),
                            )
                          }
                        />
                      </article>
                    ))}
                    {!visible.length && (
                      <div className="empty">
                        <Inbox size={32} />
                        <h3>A little breathing room.</h3>
                        <p>No messages match this view.</p>
                        <button
                          onClick={() => {
                            setQuery("");
                            setFilter("All messages");
                            setLabel("");
                          }}
                        >
                          Clear filters
                        </button>
                      </div>
                    )}
                  </div>
                  <footer className="list-footer">
                    {live.find((a) => a.id === account)?.mailSyncError ? (
                      <div className="mail-sync-warning" role="status">
                        <span>{live.find((a) => a.id === account).mailSyncError}</span>
                        <button disabled={busy} onClick={() => sync({ accountId: account })}>Retry sync</button>
                      </div>
                    ) : live.find((a) => a.id === account)?.mailHasMore ? (
                      <button className="load-older" disabled={busy || loadingOlder} onClick={async () => {
                        if (syncInProgress.current) return;
                        setLoadingOlder(true);
                        try { await sync({ accountId: account, older: true }); }
                        finally { setLoadingOlder(false); }
                      }}>
                        {loadingOlder ? "Loading older messages…" : "Load older messages"}
                      </button>
                    ) : (
                      <><CheckCheck size={14} /> {live.some((a) => a.id === account) ? "All available messages loaded" : "You’re all caught up. Take a breath."}</>
                    )}
                  </footer>
                </div>
                {!messagesCollapsed && (
                  <ColumnResizer
                    label="Resize message list"
                    controls="message-list"
                    value={columns.messages}
                    {...messageLimits}
                    onChange={(width) => resizeColumn("messages", width)}
                    onResizing={setResizing}
                    onReset={() =>
                      resizeColumn("messages", DEFAULT_COLUMNS.messages)
                    }
                  />
                )}
              </section>
              <section className="reader">
                {current ? (
                  <>
                    <div className="reader-toolbar">
                      <button
                        className="mobile-back"
                        onClick={() => setMobileReader(false)}
                      >
                        <ChevronLeft size={18} /> Inbox
                      </button>
                      <div className="toolbar-group">
                        <IconButton
                          icon={Archive}
                          title={
                            current.folder === "Trash" ||
                            current.folder === "Archive"
                              ? "Move to inbox"
                              : "Archive message"
                          }
                          onClick={() =>
                            update([current.id], {
                              folder:
                                current.folder === "Trash" ||
                                current.folder === "Archive"
                                  ? "Inbox"
                                  : "Archive",
                            })
                          }
                        />
                        <IconButton
                          icon={Trash2}
                          title="Move to trash"
                          onClick={() =>
                            update([current.id], { folder: "Trash" })
                          }
                        />
                        <IconButton
                          icon={Mail}
                          title="Mark unread"
                          onClick={() =>
                            update([current.id], { unread: !current.unread })
                          }
                        />
                        <span className="divider" />
                        <IconButton
                          icon={Clock}
                          title="Move to Snoozed"
                          active={current.snoozed}
                          onClick={() => {
                            update([current.id], { snoozed: !current.snoozed });
                            notify(
                              current.snoozed
                                ? "Message unsnoozed"
                                : "Moved to Snoozed — return it manually when ready",
                            );
                          }}
                        />
                        <IconButton
                          icon={Tag}
                          title="Label message"
                          onClick={() => openLabels(current.id)}
                        />
                      </div>
                      <div className="toolbar-group">
                        <span className="message-position">
                          {Math.max(
                            1,
                            visible.findIndex((m) => m.id === current.id) + 1,
                          )}{" "}
                          of {visible.length}
                        </span>
                        <IconButton
                          icon={ChevronLeft}
                          title="Previous message"
                          onClick={() => {
                            const i = visible.findIndex(
                              (m) => m.id === selected,
                            );
                            if (i > 0) openMessage(visible[i - 1]);
                          }}
                        />
                        <IconButton
                          icon={ChevronRight}
                          title="Next message"
                          onClick={() => {
                            const i = visible.findIndex(
                              (m) => m.id === selected,
                            );
                            if (i < visible.length - 1)
                              openMessage(visible[i + 1]);
                          }}
                        />
                      </div>
                    </div>
                    <div className="reader-scroll">
                      <div className="subject-line">
                        <h2>{current.subject}</h2>
                        <button
                          className={
                            "star " + (current.starred ? "starred" : "")
                          }
                          title="Star message"
                          onClick={() =>
                            update([current.id], { starred: !current.starred })
                          }
                        >
                          <Star
                            size={21}
                            fill={current.starred ? "currentColor" : "none"}
                          />
                        </button>
                      </div>
                      <div className="subject-labels">
                        <span className="tag">{current.folder}</span>
                        {current.tag && (
                          <span
                            className="tag colored-label"
                            style={labelStyle(current.tag)}
                          >
                            {current.tag}
                          </span>
                        )}
                      </div>
                      <div className="sender-details">
                        <Avatar name={current.name} color={current.color} />
                        <div>
                          <strong>{current.name}</strong>
                          <span className="sender-email">
                            {" "}
                            &lt;{current.email}&gt;
                          </span>
                          <small>
                            to {current.to || "me"} <ChevronDown size={11} />
                          </small>
                        </div>
                        <div className="grow" />
                        <span className="reader-date">{current.time}</span>
                        <IconButton
                          icon={Reply}
                          title="Reply"
                          onClick={() =>
                            setCompose({
                              to: current.email,
                              subject:
                                "Re: " + current.subject.replace(/^Re: /, ""),
                              body: "",
                              attachments: [],
                            })
                          }
                        />
                      </div>
                      <EmailBody
                        key={current.id}
                        html={current.html}
                        body={current.body}
                        downloadImagesAutomatically={
                          downloadImagesAutomatically
                        }
                      />

                      {current.attachments?.length > 0 && (
                        <div className="attachments">
                          <div className="attachment-heading">
                            <Paperclip size={15} />
                            <strong>
                              {current.attachments.length} attachments
                            </strong>
                            <span>•</span>
                            <span>
                              {current.live
                                ? "Download from your mailbox"
                                : "Local attachments"}
                            </span>
                          </div>
                          <div className="attachment-cards">
                            {current.attachments.map((a, i) => (
                              <button
                                key={i}
                                onClick={() => {
                                  if (current.live)
                                    window.open(
                                      `/api/attachments?accountId=${encodeURIComponent(current.account)}&messageId=${encodeURIComponent(current.id)}&index=${i}`,
                                      "_blank",
                                    );
                                  else if (a.content) {
                                    const blob = new Blob(
                                      [
                                        Uint8Array.from(atob(a.content), (c) =>
                                          c.charCodeAt(0),
                                        ),
                                      ],
                                      { type: "application/octet-stream" },
                                    );
                                    const url = URL.createObjectURL(blob),
                                      link = document.createElement("a");
                                    link.href = url;
                                    link.download =
                                      a.filename || a.name || "attachment";
                                    link.click();
                                    URL.revokeObjectURL(url);
                                  } else
                                    notify(
                                      "This attachment is not available locally. Sync the message to download it.",
                                    );
                                }}
                              >
                                <span
                                  className={
                                    "file-icon " + (i ? "image-file" : "")
                                  }
                                >
                                  {i ? (
                                    <Leaf size={23} />
                                  ) : (
                                    <FileText size={23} />
                                  )}
                                </span>
                                <span>
                                  <strong>{a.name || a.filename}</strong>
                                  <small>{a.size || "Attachment"}</small>
                                </span>
                                <Download size={15} />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="reply-buttons">
                        <button
                          onClick={() =>
                            setCompose({
                              to: current.email,
                              subject:
                                "Re: " + current.subject.replace(/^Re: /, ""),
                              body: "",
                              attachments: [],
                            })
                          }
                        >
                          <Reply size={16} /> Reply
                        </button>
                        <button
                          onClick={() =>
                            setCompose({
                              to: "",
                              subject: "Fwd: " + current.subject,
                              forwardedHtml:
                                textToHtml(
                                  "---------- Forwarded message ----------\nFrom: " +
                                    current.name +
                                    " <" +
                                    current.email +
                                    ">\n\n",
                                ) + (current.html || textToHtml(current.body)),
                              body:
                                "\n\n---------- Forwarded message ----------\nFrom: " +
                                current.name +
                                " <" +
                                current.email +
                                ">\n\n" +
                                current.body,
                              attachments: [],
                            })
                          }
                        >
                          <Forward size={16} /> Forward
                        </button>
                      </div>
                    </div>
                    <footer className="reader-footer">
                      <Leaf size={15} />
                      <span>A little less noise. A little more focus.</span>
                      <span className="grow" />
                      <kbd>R</kbd>
                      <small>to reply</small>
                    </footer>
                  </>
                ) : (
                  <div className="empty">
                    <Mail size={38} />
                    <h2>Your inbox, a little calmer.</h2>
                    <p>Select a message to get started.</p>
                  </div>
                )}
              </section>
            </div>
          ) : view === "calendar" ? (
            <section className="content-view calendar-view">
              <div className="view-heading">
                <div>
                  <div className="eyebrow">A LITTLE ROOM FOR WHAT MATTERS</div>
                  <h1>Your calendar</h1>
                  <p>Your plans, all in one place.</p>
                </div>
                <div className="calendar-heading-actions">
                <button className="secondary" title="Sync calendar" onClick={sync}>
                  <RefreshCw size={16} className={busy ? "spin" : ""} /> Sync
                  calendar
                </button>
                </div>
              </div>
              <div className="calendar-toolbar">
                <h2>
                  {periodTitle(month, calendarView)}
                </h2>
                <IconButton
                  icon={ChevronLeft}
                  title={`Previous ${calendarView}`}
                  onClick={() => setMonth(movePeriod(month, calendarView, -1))}
                />
                <IconButton
                  icon={ChevronRight}
                  title={`Next ${calendarView}`}
                  onClick={() => setMonth(movePeriod(month, calendarView, 1))}
                />
                <button
                  className="secondary"
                  onClick={() => setMonth(new Date())}
                >
                  Today
                </button>
                <div className="grow" />
                <div className="calendar-view-switch" role="group" aria-label="Calendar view">
                  {["day", "week", "month"].map(option => <button
                    key={option}
                    aria-pressed={calendarView === option}
                    onClick={() => setCalendarView(option)}
                  >{option[0].toUpperCase() + option.slice(1)}</button>)}
                </div>
                <span className="sync-status">
                  <span className="green-dot" />
                  {live.some((a) => a.type === "google")
                    ? "Google Calendar connected"
                    : "Local calendar · connect Google to sync"}
                </span>
              </div>
              {calendarView !== "month" ? <CalendarSchedule
                date={month}
                view={calendarView}
                events={events.filter(e => e.title.toLowerCase().includes(query.toLowerCase()))}
                onEvent={editEvent}
                onCreate={createCalendarEvent}
                onDay={openCalendarDay}
              /> : <CalendarMonth
                date={month}
                events={events.filter(e => e.title.toLowerCase().includes(query.toLowerCase()))}
                onCreate={createCalendarEvent}
                onEvent={editEvent}
                onDay={openCalendarDay}
              />}
              <p className="calendar-hint">
                {calendarView === "month" ? "Drag across days" : "Drag across time slots or all-day dates"} to create an event. Press Escape to cancel a selection. Google data refreshes
                when you select Sync.
              </p>
            </section>
          ) : (
            <section className="content-view">
              <div className="view-heading">
                <div>
                  <div className="eyebrow">KEEP YOUR CONNECTIONS CLOSE</div>
                  <h1>
                    Your people{" "}
                    <span className="count-pill">{contacts.length}</span>
                  </h1>
                  <p>A familiar face. A new possibility.</p>
                </div>
                <button className="secondary" onClick={sync}>
                  <RefreshCw size={16} /> Sync contacts
                </button>
              </div>
              <div className="contacts-table">
                <div className="contacts-header">
                  <span>Name</span>
                  <span>Email address</span>
                  <span>Company</span>
                  <span>Phone</span>
                  <span />
                </div>
                {contacts
                  .filter((c) =>
                    [c.name, c.email, c.company]
                      .join(" ")
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((c) => (
                    <div className="contact-row" key={c.id}>
                      <button
                        onClick={() =>
                          setModal({ type: "contactDetail", item: c })
                        }
                      >
                        <Avatar name={c.name} color={c.color} />
                        <strong>{c.name}</strong>
                      </button>
                      <span>{c.email}</span>
                      <span>{c.company || "—"}</span>
                      <span>{c.phone || "—"}</span>
                      <IconButton
                        icon={Mail}
                        title={"Email " + c.name}
                        onClick={() => {
                          setView("mail");
                          setCompose({
                            to: c.email,
                            subject: "",
                            body: "",
                            attachments: [],
                          });
                        }}
                      />
                    </div>
                  ))}
              </div>
              <div className="contacts-sync">
                <CheckCheck size={17} />
                {live.some((a) => a.type === "google")
                  ? "Google Contacts connected. Use Sync contacts to get the latest changes."
                  : "Your contacts are saved on this device. Connect Google to bring your address book along."}
              </div>
            </section>
          )}
        </main>
        {right && (showingTodos ? (
          <TodoSidebar
            tasks={todos}
            onChange={setTodos}
            sizing={agendaSize}
            onResize={setTodoWidth}
            onResizing={setResizing}
            onClose={() => setRight(false)}
            sidebarSwitch={sidebarSwitch}
          />
        ) : (
          <Agenda
            events={events}
            range={agendaRange}
            onRangeChange={setAgendaRange}
            sizing={agendaSize}
            onResize={setAgendaWidth}
            onResizing={setResizing}
            onClose={() => setRight(false)}
            onOpenCalendar={() => setView("calendar")}
            onEvent={editEvent}
            sidebarSwitch={sidebarSwitch}
          />
        ))}
      </div>
      {compose && (
        <div className="modal-backdrop">
          <form className="compose-modal" onSubmit={sendMessage}>
            <div className="modal-header">
              <h2>{compose.draftId ? "Edit draft" : "New message"}</h2>
              <span> {live.length ? "Connected mail" : "Local draft"}</span>
              <IconButton
                icon={X}
                title="Close and save draft"
                onClick={saveDraft}
              />
            </div>
            <div className="compose-field">
              <label>From</label>
              {live.length ? (
                <select
                  value={compose.account || live[0]?.id}
                  onChange={(e) =>
                    setCompose({ ...compose, account: e.target.value })
                  }
                >
                  {live.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.email}
                    </option>
                  ))}
                </select>
              ) : (
                <span>Connect an account to send mail</span>
              )}
            </div>
            <div className="compose-field">
              <label htmlFor="to">To</label>
              <input
                id="to"
                required
                type="text"
                autoCapitalize="none"
                spellCheck={false}
                value={compose.to}
                onChange={(e) => setCompose({ ...compose, to: e.target.value })}
                placeholder="Recipient’s email address"
              />
            </div>
            <div className="compose-field">
              <label htmlFor="cc">Cc</label>
              <input
                id="cc"
                type="text"
                autoCapitalize="none"
                spellCheck={false}
                value={compose.cc || ""}
                onChange={(e) => setCompose({ ...compose, cc: e.target.value })}
                placeholder="Optional carbon copy"
              />
              <label htmlFor="bcc">Bcc</label>
              <input
                id="bcc"
                type="text"
                autoCapitalize="none"
                spellCheck={false}
                value={compose.bcc || ""}
                onChange={(e) =>
                  setCompose({ ...compose, bcc: e.target.value })
                }
                placeholder="Optional blind copy"
              />
            </div>
            <div className="compose-field">
              <label htmlFor="subject">Subject</label>
              <input
                id="subject"
                required
                value={compose.subject}
                onChange={(e) =>
                  setCompose({ ...compose, subject: e.target.value })
                }
                placeholder="Give your message a subject"
              />
            </div>
            <RichTextEditor
              label="Message body"
              autoFocus
              placeholder="A good conversation starts here…"
              value={compose.html}
              onChange={(html) => setCompose({ ...compose, html })}
            />
            {compose.attachments?.map((f, i) => (
              <div className="compose-attachment" key={i}>
                <Paperclip size={14} />
                {f.filename}
                <button
                  type="button"
                  onClick={() =>
                    setCompose({
                      ...compose,
                      attachments: compose.attachments.filter(
                        (_, j) => j !== i,
                      ),
                    })
                  }
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            <div className="compose-footer">
              <button
                className="primary"
                disabled={busy || !live.length}
                type="submit"
              >
                <Send size={16} />
                {busy
                  ? "Sending…"
                  : live.length
                    ? "Send message"
                    : "Connect an account to send"}
              </button>
              <label className="attach-button" title="Attach a file">
                <Paperclip size={19} />
                <input
                  type="file"
                  multiple
                  onChange={async (e) => {
                    const files = await Promise.all(
                      [...e.target.files].map(
                        (f) =>
                          new Promise((resolve, reject) => {
                            if (f.size > 10 * 1024 * 1024) {
                              reject(
                                new Error("Attachments must be under 10 MB"),
                              );
                              return;
                            }
                            const reader = new FileReader();
                            reader.onload = () =>
                              resolve({
                                filename: f.name,
                                content: reader.result.split(",")[1],
                                encoding: "base64",
                              });
                            reader.onerror = () =>
                              reject(new Error("Could not read attachment"));
                            reader.readAsDataURL(f);
                          }),
                      ),
                    ).catch((e) => {
                      notify(e.message);
                      return [];
                    });
                    setCompose((c) => ({
                      ...c,
                      attachments: [...(c.attachments || []), ...files],
                    }));
                  }}
                />
              </label>
              <div className="grow" />
              <button type="button" className="text-button" onClick={saveDraft}>
                Save draft
              </button>
              <IconButton
                icon={Trash2}
                title="Discard draft"
                onClick={() => setCompose(null)}
              />
            </div>
          </form>
        </div>
      )}
      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target !== e.currentTarget) return;
            setModal(null);
            setEditing(null);
          }}
        >
          <ModalFrame
            calendar={modal === "event" || modal?.type === "eventDetail"}
            key={
              modal === "event" || modal?.type === "eventDetail"
                ? "calendar"
                : "general"
            }
            className={`modal${modal === "event" || modal?.type === "eventDetail" ? " calendar-modal" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>
                {typeof modal === "object"
                  ? modal.item.title || modal.item.name
                  : {
                      settings: "Make yourself at home",
                      imap: "Connect an email account",
                      event: "Make time for something",
                      holidays: "Import UK bank holidays",
                      contact: "Add someone new",
                      help: "A little help",
                      label: "Organize with labels",
                      inbox: "Inbox preferences",
                    }[modal]}
              </h2>
              {modal === "event" && (
                <button className="primary" type="submit" form="event-form" disabled={submittingModal}>
                  {submittingModal ? "Saving…" : editing ? "Save changes" : "Create event"}
                </button>
              )}
              <IconButton
                icon={X}
                title="Close dialog"
                onClick={() => {
                  setModal(null);
                  setEditing(null);
                }}
              />
            </div>
            {modal === "holidays" ? <HolidayImport
              load={api}
              events={events}
              year={month.getFullYear()}
              region={holidayRegion}
              onRegion={setHolidayRegion}
              onImport={(holidays, year) => {
                const count = holidays.filter(holiday => !events.some(event => event.id === holiday.id)).length;
                setEvents(previous => mergeHolidays(previous, holidays));
                setMonth(new Date(year, month.getMonth(), 1));
                setCalendarView("month");
                setModal(null);
                notify(`Imported ${count} UK bank holidays`);
              }}
            /> : modal === "settings" ? (
              <div className="modal-content settings-content">
                <div
                  className="settings-tabs"
                  role="tablist"
                  aria-label="Settings"
                >
                  {[
                    ["general", "General"],
                    ["accounts", "Accounts"],
                    ["signatures", "Signatures"],
                    ["appearance", "Appearance"],
                  ].map(([id, title]) => (
                    <button
                      type="button"
                      key={id}
                      role="tab"
                      id={"settings-tab-" + id}
                      aria-selected={settingsTab === id}
                      aria-controls={"settings-panel-" + id}
                      tabIndex={settingsTab === id ? 0 : -1}
                      onClick={() => setSettingsTab(id)}
                      onKeyDown={(e) => {
                        const tabs = [
                          "general",
                          "accounts",
                          "signatures",
                          "appearance",
                        ];
                        let index = tabs.indexOf(id);
                        if (e.key === "ArrowRight")
                          index = (index + 1) % tabs.length;
                        else if (e.key === "ArrowLeft")
                          index = (index + tabs.length - 1) % tabs.length;
                        else if (e.key === "Home") index = 0;
                        else if (e.key === "End") index = tabs.length - 1;
                        else return;
                        e.preventDefault();
                        setSettingsTab(tabs[index]);
                        document
                          .getElementById("settings-tab-" + tabs[index])
                          ?.focus();
                      }}
                    >
                      {title}
                    </button>
                  ))}
                </div>
                {settingsTab === "general" && (
                  <div
                    role="tabpanel"
                    id="settings-panel-general"
                    aria-labelledby="settings-tab-general"
                  >
                    <h3>Mail checking</h3>
                    <label className="setting-row general-setting">
                      <span>
                        Check for new mail
                        <small>
                          Live receives IMAP inbox updates and checks Gmail
                          every 10 seconds while MyMail is running, including in
                          the tray.
                        </small>
                      </span>
                      <select
                        aria-label="Check for new mail"
                        value={checkInterval}
                        onChange={(e) =>
                          setCheckInterval(Number(e.target.value))
                        }
                      >
                        {[-1, 0, 1, 2, 5, 10, 15, 30, 60].map((minutes) => (
                          <option key={minutes} value={minutes}>
                            {minutes === -1
                              ? "Live (recommended)"
                              : minutes === 0
                                ? "Manually"
                                : `Every ${minutes} ${minutes === 1 ? "minute" : "minutes"}`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="setting-row general-setting">
                      <span>
                        Check mail when MyMail opens
                        <small>
                          Refresh your connected accounts on launch.
                        </small>
                      </span>
                      <input
                        type="checkbox"
                        checked={checkOnOpen}
                        onChange={(e) => setCheckOnOpen(e.target.checked)}
                      />
                    </label>
                    <h3 className="startup-heading">
                      Startup &amp; background
                    </h3>
                    {window.mymailDesktop ? (
                      <>
                        <label className="setting-row general-setting">
                          <span>
                            Start MyMail when I sign in to Windows
                            <small>
                              Open MyMail automatically at system startup.
                            </small>
                          </span>
                          <input
                            type="checkbox"
                            disabled={!desktopPreferences || savingPreferences}
                            checked={desktopPreferences?.openAtLogin || false}
                            onChange={(e) =>
                              saveDesktopPreference({
                                openAtLogin: e.target.checked,
                              })
                            }
                          />
                        </label>
                        <label className="setting-row general-setting">
                          <span>
                            Keep running when the window closes
                            <small>
                              Continue checking mail in the system tray. Use
                              Quit MyMail in the tray menu to exit.
                            </small>
                          </span>
                          <input
                            type="checkbox"
                            disabled={!desktopPreferences || savingPreferences}
                            checked={desktopPreferences?.closeToTray || false}
                            onChange={(e) =>
                              saveDesktopPreference({
                                closeToTray: e.target.checked,
                              })
                            }
                          />
                        </label>
                      </>
                    ) : (
                      <p>
                        Startup and system tray options are available in the
                        MyMail desktop app.
                      </p>
                    )}
                    <h3 className="startup-heading">Calendar</h3>
                    <div className="setting-row general-setting">
                      <span>
                        UK bank holidays
                        <small>Choose a region and year to add official bank holidays to your calendar.</small>
                      </span>
                      <button className="secondary" title="Import UK holidays" onClick={() => setModal("holidays")}>
                        <Download size={16} /> Import UK holidays
                      </button>
                    </div>
                    <h3 className="startup-heading">Email images</h3>
                    <label className="setting-row general-setting">
                      <span>
                        Download images automatically
                        <small>
                          Load remote images when you open an email. Senders may
                          use these images to see when you read their mail.
                        </small>
                      </span>
                      <input
                        type="checkbox"
                        aria-label="Download images automatically"
                        checked={downloadImagesAutomatically}
                        onChange={(e) =>
                          setDownloadImagesAutomatically(e.target.checked)
                        }
                      />
                    </label>
                    <p className="fine-print">
                      Changes save automatically on this device. You can refresh
                      manually at any time.
                    </p>
                  </div>
                )}
                {settingsTab === "appearance" && (
                  <div
                    role="tabpanel"
                    id="settings-panel-appearance"
                    aria-labelledby="settings-tab-appearance"
                  >
                    <fieldset className="appearance-setting">
                      <legend>Appearance</legend>
                      <p>
                        Choose how MyMail looks. Your choice is saved on this
                        device.
                      </p>
                      <div className="appearance-options">
                        {[false, true].map((isDark) => (
                          <label
                            className="appearance-option"
                            key={String(isDark)}
                          >
                            <input
                              type="radio"
                              name="appearance"
                              value={isDark ? "dark" : "light"}
                              checked={dark === isDark}
                              onChange={() => setDark(isDark)}
                            />
                            <span>
                              {isDark ? <Moon size={19} /> : <Sun size={19} />}
                              {isDark ? "Dark" : "Light"}
                              <Check className="appearance-check" size={16} />
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <fieldset className="appearance-setting">
                      <legend>Message list spacing</legend>
                      <p>
                        Choose Comfortable for extra space or Compact to see
                        more messages. Changes save automatically on this
                        device.
                      </p>
                      <div className="appearance-options">
                        {["comfortable", "compact"].map((density) => (
                          <label className="appearance-option" key={density}>
                            <input
                              type="radio"
                              name="message-density"
                              value={density}
                              checked={messageDensity === density}
                              onChange={() => changeMessageDensity(density)}
                            />
                            <span>
                              {density === "compact"
                                ? "Compact"
                                : "Comfortable"}
                              <Check className="appearance-check" size={16} />
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                )}
                {settingsTab === "signatures" && (
                  <div
                    role="tabpanel"
                    id="settings-panel-signatures"
                    aria-labelledby="settings-tab-signatures"
                  >
                    <h3>Account signatures</h3>
                    <p>
                      Automatically included in new messages, replies and
                      forwards. Saved on this device.
                    </p>
                    {live.length ? (
                      <>
                        <label className="signature-account">
                          Email account
                          <select
                            value={
                              live.some((a) => a.id === signatureAccount)
                                ? signatureAccount
                                : live[0].id
                            }
                            onChange={(e) =>
                              setSignatureAccount(e.target.value)
                            }
                          >
                            {live.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.email}
                              </option>
                            ))}
                          </select>
                        </label>
                        {(() => {
                          const sender =
                            live.find((a) => a.id === signatureAccount) ||
                            live[0];
                          const key = sender.email.toLowerCase();
                          return (
                            <RichTextEditor
                              key={key}
                              label="Signature"
                              placeholder="Your name, role and contact details…"
                              value={signatures[key] || ""}
                              onChange={(html) =>
                                setSignatures((previous) => ({
                                  ...previous,
                                  [key]: html,
                                }))
                              }
                            />
                          );
                        })()}
                        <p className="fine-print">
                          Changes save automatically. Leave the signature empty
                          to turn it off for this account.
                        </p>
                      </>
                    ) : (
                      <p>
                        Connect an email account in the Accounts tab to add a
                        signature.
                      </p>
                    )}
                  </div>
                )}
                {settingsTab === "accounts" && (
                  <div
                    role="tabpanel"
                    id="settings-panel-accounts"
                    aria-labelledby="settings-tab-accounts"
                  >
                    <p>All your accounts. One calm workspace.</p>
                    <label className="setting-row general-setting">
                      <span>
                        Default account
                        <small>Open this account's inbox when MyMail starts.</small>
                      </span>
                      <select
                        aria-label="Default account"
                        value={live.length ? resolvedDefaultAccount : ""}
                        disabled={!live.length}
                        onChange={(event) => {
                          setDefaultAccount(event.target.value);
                          setAccount(event.target.value);
                          goFolder("Inbox");
                        }}
                      >
                        {!live.length && <option value="">Connect an account first</option>}
                        {live.map((a) => (
                          <option key={a.id} value={a.id}>{a.email}</option>
                        ))}
                      </select>
                    </label>
                    <div className="connection-card">
                      <span className="google-g">G</span>
                      <div>
                        <strong>Google account</strong>
                        <p>Gmail, Calendar & Contacts, together.</p>
                      </div>
                      <button
                        className="secondary"
                        onClick={async () => {
                          try {
                            const { url } = await api("auth/google");
                            location.href = url;
                          } catch (e) {
                            notify(e.message);
                          }
                        }}
                      >
                        Connect
                      </button>
                    </div>
                    <div className="connection-card">
                      <Mail size={25} />
                      <div>
                        <strong>IMAP / SMTP</strong>
                        <p>Bring your own email provider.</p>
                      </div>
                      <button
                        className="secondary"
                        onClick={() => setModal("imap")}
                      >
                        Connect
                      </button>
                    </div>
                    {live.map((a) => (
                      <div className="connected-account" key={a.id}>
                        <span className="green-dot" />
                        <span>
                          {a.email}
                          <small>
                            {a.type === "google"
                              ? "Gmail + Calendar + Contacts"
                              : "IMAP / SMTP"}
                          </small>
                        </span>
                        <button
                          className="text-button"
                          onClick={async () => {
                            try {
                              await api("accounts/" + a.id, null, "DELETE");
                              setLive((p) => p.filter((x) => x.id !== a.id));
                              setMails((p) =>
                                p.filter((m) => m.account !== a.id),
                              );
                              setContacts((p) =>
                                p.filter((c) => c.account !== a.id),
                              );
                              setEvents((p) =>
                                p.filter((e) => e.account !== a.id),
                              );
                              notify("Account disconnected");
                            } catch (e) {
                              notify(e.message);
                            }
                          }}
                        >
                          Disconnect
                        </button>
                      </div>
                    ))}
                    <p className="fine-print">
                      {window.mymailDesktop
                        ? "Accounts are encrypted with Windows-backed storage and restored when you reopen MyMail."
                        : "Connections stay in server memory for this local session."}
                      Mail and local changes are saved on this device. Google
                      sync imports up to 100 contacts and 250 upcoming events.
                    </p>
                  </div>
                )}
              </div>
            ) : ["imap", "event", "contact"].includes(modal) ? (
              <form id={modal === "event" ? "event-form" : undefined} className={`modal-content form-grid${modal === "event" ? " event-form" : ""}`} onSubmit={submitModal}>
                {modal === "event" ? (
                  <EventEditor
                    event={editing}
                    date={eventDate || dateKey(new Date())}
                    time={eventTime}
                    selection={eventSelection}
                  />
                ) : (
                  (modal === "imap"
                    ? [
                        ["email", "Email address", "email"],
                        ["password", "Password or app password", "password"],
                        ["imapHost", "IMAP server", "text"],
                        ["imapPort", "IMAP port", "number"],
                        ["smtpHost", "SMTP server", "text"],
                        ["smtpPort", "SMTP port", "number"],
                      ]
                    : [
                        ["name", "Full name", "text"],
                        ["email", "Email address", "email"],
                        ["company", "Company", "text"],
                        ["phone", "Phone number", "tel"],
                      ]
                  ).map(([name, l, type]) => (
                    <label key={name}>
                      {l}
                      <input
                        name={name}
                        type={type}
                        required={
                          !["company", "phone", "location"].includes(name)
                        }
                        defaultValue={
                          editing?.[name] ??
                          (name === "imapPort"
                            ? 993
                            : name === "smtpPort"
                              ? 465
                              : name === "duration"
                                ? 60
                                : name === "date"
                                  ? eventDate ||
                                    new Date().toLocaleDateString("en-CA")
                                  : "")
                        }
                        min={type === "number" ? 1 : undefined}
                      />
                    </label>
                  ))
                )}
                <p className="fine-print">
                  {modal === "imap"
                    ? "Uses encrypted IMAP (993) and SMTP (465 or STARTTLS on 587). Your password is never saved to browser storage."
                    : live.some((a) => a.type === "google")
                      ? "This will be created in your connected Google account."
                      : "Saved locally. Connect Google in Settings to create synced items."}
                </p>
                {modal === "event" && editing && (
                  <button type="button" className="secondary" onClick={() => setModal({ type: "eventDetail", item: editing })}>
                    Event details
                  </button>
                )}
                {modal !== "event" && <button className="primary" disabled={submittingModal}>
                  {submittingModal
                    ? "Working…"
                    : modal === "imap"
                      ? "Connect account"
                      : modal === "event"
                        ? editing
                          ? "Save changes"
                          : "Create event"
                        : "Save contact"}
                </button>}
              </form>
            ) : modal === "help" ? (
              <div className="modal-content">
                <p>Your email, with a little less friction.</p>
                <div className="setting-row">
                  <span>Compose a new message</span>
                  <kbd>C</kbd>
                </div>
                <div className="setting-row">
                  <span>Search your workspace</span>
                  <kbd>/</kbd>
                </div>
                <div className="setting-row">
                  <span>Close a dialog</span>
                  <kbd>Esc</kbd>
                </div>
                <p>
                  Connect Gmail or IMAP in Settings. Calendar and contacts sync
                  through your connected Google account. Use the refresh button
                  to fetch changes.
                </p>
              </div>
            ) : modal === "label" ? (
              <LabelManager
                labels={labels}
                selected={
                  mails.find((message) => message.id === labelMessageId)?.tag ||
                  ""
                }
                onSave={saveLabel}
                onDelete={deleteLabel}
                onApply={
                  labelMessageId
                    ? (name) => {
                        setMails((previous) =>
                          previous.map((message) =>
                            message.id === labelMessageId
                              ? { ...message, tag: name }
                              : message,
                          ),
                        );
                        setModal(null);
                      }
                    : undefined
                }
              />
            ) : modal === "inbox" ? (
              <div className="modal-content">
                <button
                  className="label-option"
                  onClick={() => {
                    update(
                      visible.map((m) => m.id),
                      { unread: false },
                    );
                    setModal(null);
                  }}
                >
                  <CheckCheck size={18} />
                  Mark all messages as read
                </button>
                <button
                  className="label-option"
                  onClick={() => {
                    setSort(!sort);
                    setModal(null);
                  }}
                >
                  <SlidersHorizontal size={18} />
                  Reverse message order
                </button>
                <button
                  className="label-option"
                  onClick={() => {
                    setModal(null);
                    sync();
                  }}
                >
                  <RefreshCw size={18} />
                  Sync all accounts
                </button>
              </div>
            ) : typeof modal === "object" ? (
              <div className="modal-content detail-content">
                {modal.type === "contactDetail" ? (
                  <>
                    <Avatar name={modal.item.name} color={modal.item.color} />
                    <p>{modal.item.email}</p>
                    <p>{modal.item.company}</p>
                    <p>{modal.item.phone}</p>
                    <button
                      className="primary"
                      onClick={() => {
                        setCompose({
                          to: modal.item.email,
                          subject: "",
                          body: "",
                          attachments: [],
                        });
                        setModal(null);
                      }}
                    >
                      <Mail size={16} /> Write an email
                    </button>
                  </>
                ) : (
                  <>
                    <EventDetails event={modal.item} />
                  </>
                )}
                <button
                  className="secondary"
                  onClick={() => {
                    setEditing(modal.item);
                    setModal(
                      modal.type === "contactDetail" ? "contact" : "event",
                    );
                  }}
                >
                  <Pencil size={14} /> Edit{" "}
                  {modal.type === "contactDetail" ? "contact" : "event"}
                </button>
                <button
                  className="danger-button"
                  onClick={async () => {
                    try {
                      if (modal.item.live)
                        await api(
                          (modal.type === "contactDetail"
                            ? "contacts/"
                            : "events/") + encodeURIComponent(modal.item.id),
                          { accountId: modal.item.account },
                          "DELETE",
                        );
                      if (modal.type === "contactDetail")
                        setContacts((p) =>
                          p.filter((c) => c.id !== modal.item.id),
                        );
                      else
                        setEvents((p) =>
                          p.filter((c) => c.id !== modal.item.id),
                        );
                      setModal(null);
                      notify("Deleted successfully");
                    } catch (e) {
                      notify(e.message);
                    }
                  }}
                >
                  Delete {modal.type === "contactDetail" ? "contact" : "event"}
                </button>
              </div>
            ) : null}
          </ModalFrame>
        </div>
      )}
      <CalendarReminders
        events={events}
        onOpen={editEvent}
      />
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
          <button onClick={() => setToast("")}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
