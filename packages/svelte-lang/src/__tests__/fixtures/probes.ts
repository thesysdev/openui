// Render and mount counts of the Box test component, by label; the messages Wrap's triggerAction saw.
export const probes = {
  renders: {} as Record<string, number>,
  mounts: 0,
  unmounts: 0,
  wrapped: [] as string[],
  reset() {
    this.renders = {};
    this.mounts = 0;
    this.unmounts = 0;
    this.wrapped = [];
  },
};
