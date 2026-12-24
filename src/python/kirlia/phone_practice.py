"""Primary Android M-D live advisor (shared across default and read-only modes)."""

from .md_live import MDAdvisor, PRACTICE_CONTEXT, PRACTICE_REVIEWS

PRIVATE = PRACTICE_CONTEXT
MODES = PRACTICE_REVIEWS


class PhonePracticeAdvisor(MDAdvisor):
    phone_practice = True
    live_md = True

    def reset(self):
        with self.lock:
            pending = getattr(self,'pending_search',None)
            if pending:
                pending[1].cancel()
            self.pending_search = self.pending_position = None
            return super().reset()

    def revoke(self):
        with self.lock:
            if self.practice_context or getattr(self,'pending_search',None):
                self.reset()

    def battle_advice(self, result):
        if not getattr(self,'singles',False):
            self.practice_context = PRIVATE
            self.ledger.practice_guards = True
        return super().battle_advice(result)

    def observe(self,ocr,image=None):
        with self.lock:
            return self._apply_practice_scope(super().observe(ocr,image))

    def observe_stream(self,ocr,image=None):
        with self.lock:
            return self._apply_practice_scope(super().observe_stream(ocr,image))

    def observe_manual(self,ocr,image=None):
        with self.lock:
            return self._apply_practice_scope(super().observe_manual(ocr,image))
