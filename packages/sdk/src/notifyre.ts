import { HttpClient } from './http'
import type {
  SendNotificationInput,
  SendNotificationResult,
  ListNotificationsQuery,
  ListNotificationsResult,
  NotificationDetail,
  CreateProjectInput,
  CreateProjectResult,
  CurrentProjectResult,
  ApiKeySummary,
  ApiKeyIssued,
  CreateTemplateInput,
  UpdateTemplateInput,
  TemplateSummary,
  TemplateDetail,
  GetPreferencesResult,
  SetPreferencesResult,
  PreferenceEntry,
  MintWidgetTokenResult,
  AnalyticsQuery,
  AnalyticsOverview,
  TimeseriesQuery,
  AnalyticsTimeseries,
} from './types'

const DEFAULT_BASE_URL = 'https://api.notifyre.dev/v1'

export interface NotifyreOptions {
  baseUrl?: string
}

class NotificationsResource {
  constructor(private readonly http: HttpClient) {}

  send(input: SendNotificationInput): Promise<SendNotificationResult> {
    return this.http.request('POST', 'notifications', { body: input })
  }

  list(query: ListNotificationsQuery = {}): Promise<ListNotificationsResult> {
    return this.http.request('GET', 'notifications', { query })
  }

  get(notificationId: string): Promise<NotificationDetail> {
    return this.http.request('GET', `notifications/${notificationId}`)
  }
}

class TemplatesResource {
  constructor(private readonly http: HttpClient) {}

  create(input: CreateTemplateInput): Promise<TemplateSummary> {
    return this.http.request('POST', 'templates', { body: input })
  }

  list(): Promise<TemplateSummary[]> {
    return this.http.request('GET', 'templates')
  }

  get(templateId: string): Promise<TemplateDetail> {
    return this.http.request('GET', `templates/${templateId}`)
  }

  update(templateId: string, input: UpdateTemplateInput): Promise<TemplateDetail> {
    return this.http.request('PUT', `templates/${templateId}`, { body: input })
  }

  delete(templateId: string): Promise<void> {
    return this.http.request('DELETE', `templates/${templateId}`)
  }
}

class PreferencesResource {
  constructor(private readonly http: HttpClient) {}

  get(userId: string): Promise<GetPreferencesResult> {
    return this.http.request('GET', `preferences/${userId}`)
  }

  set(userId: string, preferences: PreferenceEntry[]): Promise<SetPreferencesResult> {
    return this.http.request('PUT', `preferences/${userId}`, { body: { preferences } })
  }
}

class ProjectsResource {
  constructor(private readonly http: HttpClient) {}

  getCurrent(): Promise<CurrentProjectResult> {
    return this.http.request('GET', 'projects/me')
  }

  rename(projectId: string, name: string): Promise<CurrentProjectResult> {
    return this.http.request('PATCH', `projects/${projectId}`, { body: { name } })
  }
}

class ApiKeysResource {
  constructor(private readonly http: HttpClient) {}

  list(projectId: string): Promise<ApiKeySummary[]> {
    return this.http.request('GET', `projects/${projectId}/api-keys`)
  }

  create(projectId: string, name: string): Promise<ApiKeyIssued> {
    return this.http.request('POST', `projects/${projectId}/api-keys`, { body: { name } })
  }

  revoke(projectId: string, keyId: string): Promise<void> {
    return this.http.request('DELETE', `projects/${projectId}/api-keys/${keyId}`)
  }
}

class WidgetResource {
  constructor(private readonly http: HttpClient) {}

  mintToken(userId: string): Promise<MintWidgetTokenResult> {
    return this.http.request('POST', 'widget/token', { body: { userId } })
  }
}

class AnalyticsResource {
  constructor(private readonly http: HttpClient) {}

  overview(query: AnalyticsQuery = {}): Promise<AnalyticsOverview> {
    return this.http.request('GET', 'analytics/overview', { query })
  }

  timeseries(query: TimeseriesQuery = {}): Promise<AnalyticsTimeseries> {
    return this.http.request('GET', 'analytics/timeseries', { query })
  }
}

export class Notifyre {
  readonly notifications: NotificationsResource
  readonly templates: TemplatesResource
  readonly preferences: PreferencesResource
  readonly projects: ProjectsResource
  readonly apiKeys: ApiKeysResource
  readonly widget: WidgetResource
  readonly analytics: AnalyticsResource

  constructor(apiKey: string, options: NotifyreOptions = {}) {
    const http = new HttpClient({ baseUrl: options.baseUrl ?? DEFAULT_BASE_URL, apiKey })
    this.notifications = new NotificationsResource(http)
    this.templates = new TemplatesResource(http)
    this.preferences = new PreferencesResource(http)
    this.projects = new ProjectsResource(http)
    this.apiKeys = new ApiKeysResource(http)
    this.widget = new WidgetResource(http)
    this.analytics = new AnalyticsResource(http)
  }

  /**
   * The only unauthenticated call — creates a project and returns its first API key.
   * No Notifyre instance needed yet since there's no key to construct one with.
   */
  static createProject(
    input: CreateProjectInput,
    options: NotifyreOptions = {},
  ): Promise<CreateProjectResult> {
    const http = new HttpClient({ baseUrl: options.baseUrl ?? DEFAULT_BASE_URL })
    return http.request('POST', 'projects', { body: input })
  }
}
