"""Small REST client. No ambient proxies, cookies, credentials or redirects."""
import json,os,re,ipaddress,urllib.parse as urls,urllib.request as net,urllib.error as errors

def require(ok,msg='外部回执与本次任务不符'):
    if not ok:raise ValueError(msg)

def unique(pairs):
    d=dict(pairs)
    require(len(d)==len(pairs),'外部数据有重复字段')
    return d

def parse(data):return json.loads(data,object_pairs_hook=unique)
def encode(data):return json.dumps(data,sort_keys=True,ensure_ascii=False,allow_nan=False,separators=(',',':'))
def uuid(value):
    require(isinstance(value,str) and re.fullmatch(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}',value),'需要完整的 UUID')
    return value

class NoRedirect(net.HTTPRedirectHandler):
    def redirect_request(self,*args,**kw):return None

class Api:
    def __init__(self,base,token='',run=None,local=False):
        self.url=base.rstrip('/')
        parts=urls.urlsplit(self.url)
        require(not(parts.username or parts.password or parts.query or parts.fragment) and '@' not in parts.netloc and parts.hostname
                and parts.path in ('','/api') and not any(c.isspace() for c in base),'后端地址须为纯站点地址')
        try:loop=ipaddress.ip_address(parts.hostname).is_loopback
        except ValueError:loop=parts.hostname=='localhost'
        require(parts.scheme=='https' or (parts.scheme=='http' and loop),'远端连接需要 HTTPS')
        require(token or (loop and local),'需配置单独授权的访问令牌或显式允许本机信任模式')
        if not parts.path:self.url+='/api'
        self.headers={'Accept':'application/json','Content-Type':'application/json','Origin':self.url[:-4]}
        if token:self.headers['Authorization']='Bearer '+token
        if run:self.headers['X-Paperclip-Run-Id']=uuid(run)
        self.http=net.build_opener(net.ProxyHandler({}),NoRedirect())
    def call(self,path,body=None,method=None):
        req=net.Request(self.url+path,data=None if body is None else encode(body).encode(),method=method,headers=self.headers)
        with self.http.open(req,timeout=7) as r:
            require(r.status!=206 and not r.headers.get('Content-Range') and 'rel="next"' not in r.headers.get('Link',''),
                    '外部列表不完整，等待对账')
            raw=r.read(8*1024*1024+1)
            require(len(raw)<=8*1024*1024,'外部响应超出读取范围')
            if r.status==204:return None
            return parse(raw) if raw else {}
    def issue(self,ident):
        data=self.call('/issues/'+uuid(ident)+'?view=thread')
        return data.get('issue',data)
def decode_job(row):
    require(row['description'].startswith('ACP-WORK/1\n'))
    return parse(row['description'].split('\n',1)[1])

