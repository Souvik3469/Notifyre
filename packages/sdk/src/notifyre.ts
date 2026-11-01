import { HttpClient } from './http'
import type {
  SendNotificationInput,
  SendNotificationResult,
  ListNotificationsQuery,
  ListNotificationsResult,
  NotificationDetail,
  CurrentProjectResult,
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

const DEFAULT_BASE_URL = 'https://notifyre-api.onrender.com/v1'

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
  readonly widget: WidgetResource
  readonly analytics: AnalyticsResource

  constructor(apiKey: string, options: NotifyreOptions = {}) {
    const http = new HttpClient({ baseUrl: options.baseUrl ?? DEFAULT_BASE_URL, apiKey })
    this.notifications = new NotificationsResource(http)
    this.templates = new TemplatesResource(http)
    this.preferences = new PreferencesResource(http)
    this.projects = new ProjectsResource(http)
    this.widget = new WidgetResource(http)
    this.analytics = new AnalyticsResource(http)
  }
}
