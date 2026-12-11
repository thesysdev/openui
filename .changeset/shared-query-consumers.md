---
"@openuidev/lang-core": patch
---

Deliver shared query responses to remaining consumers when the initiating query is removed or changes arguments. Keep their refetch state consistent and prevent evicted requests from changing a newer request with the same cache key.
