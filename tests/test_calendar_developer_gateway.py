"""No live connections: test the WSGI gateway with a synthetic store."""
import sys
from pathlib import Path
import json
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gateway"))
from calendar_developer_gateway import create_app

KEY="psd_api_"+"a"*64
ID="a1234567-1234-1234-1234-123456789abc"
ORIGIN="https://example.org"
QUERY="start=2026-12-13&end=2026-12-19&limit=2"

class Store:
    def __init__(self,api=200,widget=200):
        self.api=api;self.widget=widget;self.calls=[]
    def api_authorize(self,key):
        self.calls.append("authorize");return {"status":self.api}
    def widget_authorize(self,identifier):
        self.calls.append("widget");return {"status":self.widget,"origin":ORIGIN}
    def events(self,*args):
        self.calls.append("events");return [{"psdid":"MOCK","actual":None}]

def request(app,path="/api/calendar/v1/events",query=QUERY,key=KEY,method="GET"):
    state={}
    def response(status,headers):
        state.update(status=int(status.split()[0]),headers=dict(headers))
    body=b"".join(app({"PATH_INFO":path,"QUERY_STRING":query,"REQUEST_METHOD":method,
                      "HTTP_AUTHORIZATION":"Bearer "+key if key else ""},response))
    return state["status"],state["headers"],body

class Tests(unittest.TestCase):
    def test_default_closed(self):
        s=Store();self.assertEqual(request(create_app(s))[0],503);self.assertEqual(s.calls,[])
    def test_missing_key(self):
        s=Store();self.assertEqual(request(create_app(s,enabled=True),key="")[0],401);self.assertEqual(s.calls,[])
    def test_bad_key(self):
        s=Store();self.assertEqual(request(create_app(s,enabled=True),key="notvalid")[0],401)
    def test_invalid_window(self):
        s=Store();self.assertEqual(request(create_app(s,enabled=True),query="start=2026-12-01&end=2026-12-31")[0],400);self.assertEqual(s.calls,[])
    def test_invalid_pagination(self):
        s=Store();self.assertEqual(request(create_app(s,enabled=True),query=QUERY.replace("limit=2","limit=5000"))[0],400)
    def test_key_in_url_not_accepted(self):
        s=Store();self.assertEqual(request(create_app(s,enabled=True),query=QUERY+"&key="+KEY,key="")[0],401)
    def test_valid(self):
        s=Store();status,h,body=request(create_app(s,enabled=True));self.assertEqual(status,200);self.assertEqual(s.calls,["authorize","events"]);self.assertEqual(h["Cache-Control"],"no-store");self.assertNotIn(KEY.encode(),body);self.assertIsNone(json.loads(body)["events"][0]["actual"])
    def test_revoked(self):
        s=Store(api=401);self.assertEqual(request(create_app(s,enabled=True))[0],401);self.assertEqual(s.calls,["authorize"])
    def test_quota(self):
        s=Store(api=429);status,h,_=request(create_app(s,enabled=True));self.assertEqual(status,429);self.assertEqual(h["Retry-After"],"60");self.assertNotIn("events",s.calls)
    def test_db_error_safe(self):
        s=Store();s.events=lambda *a: (_ for _ in ()).throw(RuntimeError("secret connection DSN"));status,_,body=request(create_app(s,enabled=True));self.assertEqual(status,503);self.assertNotIn(b"secret",body)
    def test_method(self):
        self.assertEqual(request(create_app(Store(),enabled=True),method="POST")[0],405)
    def test_missing_widget_bundle(self):
        s=Store();self.assertEqual(request(create_app(s,enabled=True),path="/widget/calendar.html",query="id="+ID)[0],503);self.assertEqual(s.calls,[])
    def test_widget_csp(self):
        s=Store();app=create_app(s,enabled=True,widget_template="<p>{{PSD_WIDGET_ID}} {{PSD_WIDGET_THEME}}</p>")
        st,h,body=request(app,path="/widget/calendar.html",query="id="+ID+"&theme=dark")
        self.assertEqual(st,200);self.assertEqual(h["Content-Security-Policy"],"frame-ancestors "+ORIGIN);self.assertIn(ID.encode(),body);self.assertIn(b"dark",body)
    def test_widget_revoked(self):
        s=Store(widget=404);app=create_app(s,enabled=True,widget_template="<p>mock</p>");self.assertEqual(request(app,path="/widget/calendar.html",query="id="+ID)[0],404)
    def test_widget_bad_origin(self):
        s=Store();s.widget_authorize=lambda i:{"status":200,"origin":"https://x.org; frame-ancestors *"}
        app=create_app(s,enabled=True,widget_template="<p>mock</p>");self.assertEqual(request(app,path="/widget/calendar.html",query="id="+ID)[0],503)

if __name__=="__main__":
    unittest.main(verbosity=2)
