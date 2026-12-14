#include <node_api.h>

// A single app-level controller outlives the disposable library window.
void registerMedia(napi_env env, napi_value module);
