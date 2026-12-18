export const styles = `
.dcr-settings{max-width:900px;padding:8px 2px 30px;color:var(--dsw-alias-label-primary,inherit);font-size:14px;line-height:1.6}
.dcr-settings h2{font-size:20px;margin:0 0 8px}.dcr-settings p{margin:8px 0 14px}.dcr-settings fieldset{border:1px solid var(--dsw-alias-border-primary,#8885);border-radius:12px;padding:16px;margin:20px 0;min-width:0}.dcr-settings legend{font-weight:600;padding:0 7px}.dcr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px 18px}.dcr-field{display:flex;flex-direction:column;gap:6px;margin-bottom:12px;min-width:0}.dcr-field input,.dcr-field select{box-sizing:border-box;min-width:0;width:100%;border:1px solid var(--dsw-alias-border-primary,#8886);border-radius:7px;padding:8px 10px;background:var(--dsw-alias-bg-base,transparent);color:inherit;font:inherit}.dcr-toggle{display:flex;align-items:flex-start;gap:8px;margin:10px 0 16px}.dcr-toggle input{margin-top:5px}.dcr-settings button{font:inherit;color:inherit;border:1px solid var(--dsw-alias-border-primary,#8886);background:var(--dsw-alias-bg-secondary,transparent);border-radius:7px;padding:7px 12px;cursor:pointer}.dcr-settings button:disabled{cursor:default;opacity:.55}.dcr-settings input:focus-visible,.dcr-settings select:focus-visible,.dcr-settings button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}.dcr-settings [data-action=save]{background:var(--dsw-alias-brand-primary,#4d6bfe);color:white;border-color:transparent}.dcr-actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.dcr-hint,.dcr-field small{font-size:12px;color:var(--dsw-alias-label-secondary,#888)}.dcr-hint{display:block;margin:7px 0}.dcr-disclosure{background:var(--dsw-alias-bg-secondary,#8881);border-radius:8px;padding:12px}.dcr-error{color:var(--dsw-alias-state-error-primary,#d54941);overflow-wrap:anywhere}.dcr-success{color:var(--dsw-alias-state-success-primary,#16945f)}
.dcr-recall{font-size:14px;line-height:24px;color:var(--dsw-alias-label-tertiary,#888);position:relative;overflow:hidden;display:flex;gap:8px;align-items:center}.dcr-recall svg{width:16px;height:16px;flex:none}.dcr-recall.running span:after{content:'';position:absolute;top:0;bottom:0;width:140px;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--dsw-alias-bg-base,#fff) 45%,transparent),transparent);animation:dcr-sweep 1.8s infinite}.dcr-recall.failed{color:var(--dsw-alias-state-error-primary,#d54941)}@keyframes dcr-sweep{from{left:-140px}to{left:100%}}@media(prefers-reduced-motion:reduce){.dcr-recall.running span:after{animation:none;display:none}}

.dcr-test,.dcr-feedback,.dcr-vector-line,.dcr-notice{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap}
.dcr-feedback{font-size:13px;border-radius:7px;padding:7px 10px;background:color-mix(in srgb,currentColor 8%,transparent);scroll-margin:12px;min-width:0;flex:1 1 210px}
.dcr-feedback strong,.dcr-vector-label{font-weight:600;white-space:nowrap}
.dcr-feedback.dcr-error,.dcr-vectors .dcr-error,.dcr-notice .dcr-error{color:var(--dsw-alias-state-error-primary,#b5322b)}
.dcr-feedback.dcr-success{color:var(--dsw-alias-state-success-primary,#12724b)}
.dcr-live{margin-top:16px;font-size:13px}
.dcr-live>.dcr-vectors{margin-top:6px}
.dcr-vectors{--dcr-accent:var(--dsw-alias-label-secondary,#777);padding:8px 12px;border-radius:8px;background:var(--dsw-alias-bg-secondary,#8881);font-size:13px;font-variant-numeric:tabular-nums}
.dcr-vectors[data-state=complete]{--dcr-accent:var(--dsw-alias-state-success-primary,#158052)}
.dcr-vectors[data-state=failed]{--dcr-accent:var(--dsw-alias-state-error-primary,#c13931);background:color-mix(in srgb,var(--dcr-accent) 7%,transparent)}
.dcr-vectors[data-state=running],.dcr-feedback[data-state=running]{--dcr-accent:var(--dsw-alias-brand-primary,#4d6bfe)}
.dcr-vector-label{display:inline-flex;align-items:center;gap:7px}
.dcr-vectors[data-state=failed] .dcr-vector-label{color:var(--dcr-accent)}
.dcr-vectors .dcr-error{margin-top:4px}
.dcr-vectors progress{accent-color:var(--dcr-accent);height:8px;width:clamp(64px,10vw,150px)}
.dcr-indicator{box-sizing:border-box;border-radius:50%;width:8px;height:8px;flex:none;background:var(--dcr-accent)}
.dcr-vectors[data-state=running] .dcr-indicator,.dcr-feedback[data-state=running] .dcr-indicator{width:13px;height:13px;background:none;border:2px solid var(--dcr-accent);border-right-color:transparent;animation:dcr-spin .8s linear infinite}
@keyframes dcr-spin{to{transform:rotate(1turn)}}
@media(prefers-reduced-motion:reduce){.dcr-vectors[data-state=running] .dcr-indicator,.dcr-feedback[data-state=running] .dcr-indicator{animation:none}}
.dcr-notice{font-size:13px}
.dcr-search{display:flex;flex-direction:column;height:100%;min-height:0;box-sizing:border-box;padding:16px 20px;gap:10px;color:var(--dsw-alias-label-primary,inherit);font-size:14px;line-height:1.55;overflow:auto}
.dcr-search-head{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.dcr-search-head h2{font-size:18px;margin:0}
.dcr-search-bar{display:flex;flex-direction:column;gap:8px}
.dcr-search-bar input[type=search]{box-sizing:border-box;width:100%;border:1px solid var(--dsw-alias-border-primary,#8886);border-radius:9px;padding:9px 12px;background:var(--dsw-alias-bg-base,transparent);color:inherit;font:inherit;font-size:15px}
.dcr-search-modes{display:flex;gap:6px;flex-wrap:wrap}.dcr-search-modes button,.dcr-search button{font:inherit;color:inherit;border:1px solid var(--dsw-alias-border-primary,#8886);background:transparent;border-radius:999px;padding:3px 12px;cursor:pointer}
.dcr-search-modes button.active{background:var(--dsw-alias-brand-primary,#4d6bfe);border-color:transparent;color:#fff}
.dcr-search-filters{display:flex;gap:14px;align-items:center;flex-wrap:wrap}.dcr-search-filters select{border:1px solid var(--dsw-alias-border-primary,#8886);border-radius:7px;padding:5px 8px;background:var(--dsw-alias-bg-base,transparent);color:inherit;font:inherit;max-width:100%}
.dcr-search-filters .dcr-toggle{margin:0}
.dcr-search-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr);gap:14px}.dcr-search-body.with-preview{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}
.dcr-search-results{list-style:none;margin:0;padding:0 4px 0 0;overflow:auto;min-height:0}
.dcr-result{border-bottom:1px solid var(--dsw-alias-border-primary,#8883);padding:8px 0}.dcr-result.selected .dcr-result-head{color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dcr-search .dcr-result-head{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;text-align:left;border:0;border-radius:6px;padding:4px 6px}
.dcr-result-title{font-weight:600;overflow-wrap:anywhere}.dcr-result-meta{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary,#888)}
.dcr-hits{list-style:none;margin:2px 0 0;padding:0}.dcr-search .dcr-hits button{display:flex;gap:8px;align-items:baseline;width:100%;text-align:left;border:0;border-radius:6px;padding:4px 6px;font-size:13px}
.dcr-search .dcr-hits button:hover,.dcr-search .dcr-result-head:hover,.dcr-search .dcr-hits button.selected{background:var(--dsw-alias-bg-secondary,#8881)}
.dcr-who{flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary,#888)}.dcr-snippet{overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,inherit)}
.dcr-badge{flex:none;font-size:11px;border:1px solid var(--dsw-alias-border-primary,#8886);border-radius:999px;padding:0 6px}
.dcr-search mark{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 22%,transparent);color:inherit;border-radius:3px;padding:0 1px}
.dcr-preview{display:flex;flex-direction:column;min-height:0;border:1px solid var(--dsw-alias-border-primary,#8884);border-radius:12px;padding:10px 12px;overflow:hidden}
.dcr-preview-head{display:flex;gap:10px;align-items:center;justify-content:space-between}.dcr-preview-head strong{overflow-wrap:anywhere}.dcr-preview-actions{display:flex;gap:6px;flex:none}
.dcr-preview-items{list-style:none;margin:8px 0;padding:0;overflow:auto;flex:1;min-height:0}
.dcr-preview-items li{padding:8px 10px;border-radius:8px;margin-bottom:6px}.dcr-preview-items li.user{background:var(--dsw-alias-bg-secondary,#8881)}
.dcr-preview-items li.target{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:-2px}
.dcr-preview-text{white-space:pre-wrap;overflow-wrap:anywhere}.dcr-search .dcr-more{align-self:center;font-size:12px}
@media (max-width:760px){.dcr-search{padding:12px}.dcr-search-body.with-preview{grid-template-columns:minmax(0,1fr)}.dcr-search-body.with-preview .dcr-search-results{display:none}}
.dcr-located{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe)!important;outline-offset:4px;border-radius:6px;transition:outline-color .6s}
`;
