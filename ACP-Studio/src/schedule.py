"""Small in-process dispatcher. Session-scoped commands are fenced again inside SQLite."""
from collections import OrderedDict
from threading import RLock

class FairSlots:
    def __init__(self,pool,limit=2):
        self.pool=pool
        self.limit=limit
        self.lock=RLock()
        self.queue=OrderedDict()
        self.busy=set()
        self.jobs=set()
        self.closed=False
    def enqueue(self,pid,jobs):
        with self.lock:
            if self.closed:return
            for resource,key,fn,args in jobs:
                if key in self.jobs:continue
                self.jobs.add(key)
                self.queue.setdefault(pid,[]).append((resource,key,fn,args))
            self._dispatch()
    def _dispatch(self):
        while not self.closed and len(self.busy)<self.limit:
            for pid in tuple(self.queue):
                items=self.queue[pid]
                chosen=next((v for v in items if v[0] not in self.busy),None)
                if chosen is None:continue
                items.remove(chosen)
                if items:self.queue.move_to_end(pid)
                else:del self.queue[pid]
                self.busy.add(chosen[0])
                self.pool.submit(self._work,*chosen)
                break
            else:return
    def _work(self,resource,key,fn,args):
        try:fn(*args)
        finally:
            with self.lock:
                self.busy.remove(resource);self.jobs.remove(key)
                self._dispatch()
    def cancel_waiting(self,pid):
        with self.lock:
            for job in self.queue.pop(pid,[]):self.jobs.remove(job[1])
    def close(self):
        with self.lock:self.closed=True;self.queue.clear()
