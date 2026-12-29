"""Guarded PSD Calendar gateway candidate (WSGI).

No production connectivity or credentials are included. Deploy only behind a
verified TLS proxy after the operator approves the narrow read-only projection,
widget adapter and role grants described in the deployment checklist.
"""
from datetime import date, timedelta
import json
import os
import re
from pathlib import Path
from urllib.parse import parse_qs

KEY = re.compile(r"psd_api_[a-f0-9]{64}\Z")
UUID = re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\Z")
ORIGIN = re.compile(r"https://(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*\Z")
STATUS = {200:"200 OK",400:"400 Bad Request",401:"401 Unauthorized",
          404:"404 Not Found",405:"405 Method Not Allowed",429:"429 Too Many Requests",
          503:"503 Service Unavailable"}


class PostgresStore:
    """Dedicated least-privilege database login; never the site service role."""
    def __init__(self, dsn):
        self.dsn = dsn

    def _query(self, statement, params, *, rows=False):
        import psycopg
        # Transaction is committed before returning quota authorization.
        with psycopg.connect(self.dsn, connect_timeout=5,
                             options="-c statement_timeout=5000") as conn:
            with conn.cursor() as cur:
                cur.execute(statement, params)
                return cur.fetchall() if rows else cur.fetchone()[0]

    def api_authorize(self, key):
        return self._query("SELECT psd_calendar_api_private.gateway_api_authorize(%s)", (key,))

    def widget_authorize(self, identifier):
        return self._query("SELECT psd_calendar_api_private.gateway_widget_authorize(%s::uuid)", (identifier,))

    def events(self, start, end, limit, offset):
        # Fixed relation name, fixed projection shape. The operator must supply
        # the independently authorized Calendar V5 read-only projection view.
        rows = self._query(
            "SELECT payload FROM psd_calendar_api_private.approved_event_projection_v2 "
            "WHERE calendar_day BETWEEN %s AND %s "
            "ORDER BY calendar_day, event_id LIMIT %s OFFSET %s",
            (start, end, limit, offset), rows=True)
        return [r[0] for r in rows]


def parse_window(query):
    if set(query) - {"start","end","limit","offset"} or any(len(v)!=1 for v in query.values()):
        raise ValueError("Invalid query")
    start = date.fromisoformat(query["start"][0])
    end = date.fromisoformat(query["end"][0])
    if end < start or end-start > timedelta(days=13):
        raise ValueError("Date window must be at most 14 days")
    limit = int(query.get("limit",["100"])[0])
    offset = int(query.get("offset",["0"])[0])
    if not 1 <= limit <= 250 or not 0 <= offset <= 5000:
        raise ValueError("Invalid pagination")
    return start,end,limit,offset


def create_app(store, *, enabled=False, widget_template=None):
    """Template must be a separately verified, licensed original Calendar adapter.

    No default template or fallback to the existing public calendar is allowed.
    Adapter is installed only when all feature/data parity tests have passed.
    """
    def app(environ, start_response):
        def output(status, body, *, content_type="application/json; charset=utf-8", extra=()):
            if not isinstance(body, bytes):
                body=json.dumps(body, separators=(",",":"),ensure_ascii=False).encode("utf-8")
            headers=[("Content-Type",content_type),("Content-Length",str(len(body))),
                     ("Cache-Control","no-store"),("X-Content-Type-Options","nosniff"),
                     ("Referrer-Policy","no-referrer")]
            if not any(k.lower()=="content-security-policy" for k,_ in extra):
                headers.append(("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'"))
            if status==429: headers.append(("Retry-After","60"))
            headers.extend(extra)
            start_response(STATUS.get(status,STATUS[503]),headers)
            return [body]

        def reject(status):
            return output(status,{"error":{400:"invalid_request",401:"unauthorized",404:"not_found",405:"method_not_allowed",429:"rate_limited",503:"unavailable"}.get(status,"unavailable")})

        if not enabled or store is None:
            return reject(503)
        if environ.get("REQUEST_METHOD")!="GET":
            return reject(405)
        path=environ.get("PATH_INFO","")
        query_string=environ.get("QUERY_STRING","")
        if len(query_string)>1000:
            return reject(400)
        try:
            query=parse_qs(query_string,keep_blank_values=True,max_num_fields=6)
            if path=="/api/calendar/v1/events":
                # Never accept keys in URLs. Do not include keys in logging/errors.
                authorization=environ.get("HTTP_AUTHORIZATION","")
                if not authorization.startswith("Bearer ") or not KEY.fullmatch(authorization[7:]):
                    return reject(401)
                try: window=parse_window(query)
                except (KeyError,ValueError,TypeError): return reject(400)
                result=store.api_authorize(authorization[7:])
                status=result.get("status",503)
                if status!=200: return reject(status if status in (401,429,503) else 503)
                events=store.events(*window)
                if not isinstance(events,list) or len(events)>window[2] or any(not isinstance(row,dict) for row in events):
                    return reject(503)
                return output(200,{"events":events,"limit":window[2],"offset":window[3]})
            if path=="/widget/calendar.html":
                if set(query)-{"id","theme"} or any(len(v)!=1 for v in query.values()): return reject(400)
                identifier=query.get("id",[""])[0]
                theme=query.get("theme",["light"])[0]
                if not UUID.fullmatch(identifier) or theme not in ("light","dark"): return reject(400)
                if widget_template is None: return reject(503)
                result=store.widget_authorize(identifier)
                status=result.get("status",503)
                if status!=200: return reject(status if status in (404,503) else 503)
                origin=result.get("origin","")
                if not ORIGIN.fullmatch(origin) or ".." in origin: return reject(503)
                # The template is fixed local, reviewed and bound to the public
                # embed ID. It must use controlled delivery, never existing raw
                # feed or authenticated PSD account operations.
                html=widget_template.replace("{{PSD_WIDGET_ID}}",identifier).replace("{{PSD_WIDGET_THEME}}",theme)
                # A verified adapter must define its own restrictive resource
                # CSP at proxy level; enforce this frame restriction regardless.
                return output(200,html.encode("utf-8"),content_type="text/html; charset=utf-8",
                              extra=(("Content-Security-Policy","frame-ancestors "+origin),))
            return reject(404)
        except Exception:
            # Do not leak driver errors, DSN, headers, queries or credentials.
            return reject(503)
    return app


def configured_app():
    enabled=os.environ.get("PSD_CALENDAR_GATEWAY_ENABLE")=="1"
    dsn=os.environ.get("PSD_CALENDAR_GATEWAY_DSN","")
    if not enabled or not dsn:
        return create_app(None)
    # The verified widget bundle is deliberately NOT shipped in this candidate.
    # Keep it unavailable until the original application adapter is validated,
    # including controlled data/history/accuracy delivery and CSP.
    return create_app(PostgresStore(dsn), enabled=True)


application=configured_app()
