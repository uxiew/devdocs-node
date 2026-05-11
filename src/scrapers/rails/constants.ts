import type { RdocUrlOptions } from '../shared/rdoc.js';

export const RAILS_API_BASE_URL = 'https://api.rubyonrails.org/';
export const RAILS_GUIDES_BASE_URL = 'https://guides.rubyonrails.org/v8.1/';
export const RAILS_ROOT_PATH = 'index';
export const RAILS_SEARCH_INDEX_PATH = 'js/search_index';
export const RAILS_RELEASE = '8.1.3';

export const RAILS_API_OPTIONS: RdocUrlOptions = {
  baseUrl: RAILS_API_BASE_URL,
  rootPath: RAILS_ROOT_PATH,
  skipPaths: new Set([
    'guides/credits.html',
    'guides/ruby_on_rails_guides_guidelines.html',
    'guides/contributing_to_ruby_on_rails.html',
    'guides/development_dependencies_install.html',
    'guides/api_documentation_guidelines.html',
    'ActionController/Instrumentation.html',
    'ActionController/Rendering.html',
    'ActionDispatch/DebugExceptions.html',
    'ActionDispatch/Journey/Parser.html',
    'ActionDispatch/Reloader.html',
    'ActionDispatch/Routing/HtmlTableFormatter.html',
    'ActionDispatch/ShowExceptions.html',
    'ActionView/FixtureResolver.html',
    'ActionView/LogSubscriber.html',
    'ActionView/TestCase/Behavior/RenderedViewsCollection.html',
    'ActiveRecord/Tasks/DatabaseTasks.html',
    'ActiveSupport/Dependencies/WatchStack.html',
    'ActiveSupport/Notifications/Fanout.html',
    'ActionDispatch/www.example.com',
    'ActionDispatch/Http/www.rubyonrails.org',
    'ActionDispatch/Http/www.rubyonrails.co.uk',
    "'TZ'",
    'active_record_migrations.html',
    'association_basics.html'
  ]),
  skipPatterns: [
    /history/iu,
    /rakefile/iu,
    /changelog/iu,
    /readme/iu,
    /news/iu,
    /license/iu,
    /release_notes/u,
    /^ActionController\/Testing/u,
    /^ActionView\/LookupContext/u,
    /^ActionView\/Resolver/u,
    /^ActiveSupport\/Multibyte\/Unicode\//u,
    /^ActiveSupport\/XML/iu,
    /^SourceAnnotationExtractor/u,
    /^I18n\/Railtie/u,
    /^Minitest/u,
    /^Rails\/API/u,
    /^Rails\/AppBuilder/u,
    /^Rails\/PluginBuilder/u,
    /^Rails\/Generators\/Testing/u
  ]
};

export const RAILS_ATTRIBUTION = [
  '&copy; 2004&ndash;2021 David Heinemeier Hansson<br>',
  'Licensed under the MIT License.<br>',
  'Rails Guides licensed under the Creative Commons Attribution-ShareAlike 4.0 International License.'
].join('\n');

export const TYPE_BY_NAME_MATCHES: Array<[RegExp, string]> = [
  [/Assertions|::Test|Fixture/u, 'Testing'],
  [/^ActiveRecord.+mysql/iu, 'ActiveRecord/MySQL'],
  [/^ActiveRecord.+postgresql/iu, 'ActiveRecord/PostgreSQL'],
  [/^ActiveRecord.+sqlite/iu, 'ActiveRecord/SQLite'],
  [/^ActiveRecord.+Assoc/u, 'ActiveRecord/Associations'],
  [/^ActiveRecord.+Attribute/u, 'ActiveRecord/Attributes'],
  [/^ActiveRecord.+ConnectionAdapters/u, 'ActiveRecord/Connection'],
  [/^ActiveSupport.+(Subscriber|Notifications)/u, 'ActiveSupport/Instrumentation']
];

export const TYPE_BY_NAME_STARTS_WITH = new Map([
  ['ActionController::Parameters', 'ActionController/Parameters'],
  ['ActionDispatch::Integration', 'Testing'],
  ['ActionDispatch::Request', 'ActionDispatch/Request'],
  ['ActionDispatch::Response', 'ActionDispatch/Response'],
  ['ActionDispatch::Routing', 'ActionDispatch/Routing'],
  ['ActionView::Helpers', 'ActionView/Helpers'],
  ['ActiveModel::Errors', 'ActiveModel/Validation'],
  ['ActiveModel::Valid', 'ActiveModel/Validation'],
  ['ActiveRecord::Batches', 'ActiveRecord/Query'],
  ['ActiveRecord::Calculations', 'ActiveRecord/Query'],
  ['ActiveRecord::Connection', 'ActiveRecord/Connection'],
  ['ActiveRecord::FinderMethods', 'ActiveRecord/Query'],
  ['ActiveRecord::Migra', 'ActiveRecord/Migration'],
  ['ActiveRecord::Query', 'ActiveRecord/Query'],
  ['ActiveRecord::Relation', 'ActiveRecord/Relation'],
  ['ActiveRecord::Result', 'ActiveRecord/Connection'],
  ['ActiveRecord::Scoping', 'ActiveRecord/Query'],
  ['ActiveRecord::SpawnMethods', 'ActiveRecord/Query'],
  ['ActiveSupport::Cach', 'ActiveSupport/Caching'],
  ['ActiveSupport::Inflector', 'ActiveSupport/Inflector'],
  ['ActiveSupport::Time', 'ActiveSupport/TimeZones'],
  ['Rails::Application', 'Rails/Application'],
  ['Rails::Engine', 'Rails/Engine'],
  ['Rails::Generators', 'Rails/Generators'],
  ['Rails::Railtie', 'Rails/Railtie']
]);
